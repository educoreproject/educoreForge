'use strict';

// Makes the validator of one kind of block from its specification. The block is read once, and every
// rule sees each line as it goes by.
//
// A rule relies on the text, the header, the order and the fields being right. So when one of these
// is wrong, only that is reported: what the other rules said would mean nothing.

const { checkFields } = require('./checkFields');
const { findTextFaults } = require('./findTextFaults');
const { forEachLine } = require('./blockText/lib/forEachLine');
const { findRules, messageOf } = require('./runRules');
const { makeProblemCollector } = require('./problemList');

const textRuleName = 'textIsWellFormed';
const orderRuleName = 'linesAreInOrder';
const rewriteRuleName = 'everyLineRewritesToItself';

const parseLine = (lineText) => {
	try {
		return { line: JSON.parse(lineText) };
	} catch (err) {
		return { fault: err.message };
	}
};

const placeOf = ({ line, lineNumber }) => (line.stableId ? `line ${lineNumber} (${line.stableId})` : `line ${lineNumber}`);

const makeBlockValidator = ({ specification, structureFolder }) => {
	const foundRuleList = findRules({ ruleList: specification.ruleList, structureFolder });
	const failureMessageByRule = Object.fromEntries(
		specification.ruleList.map(({ ruleName, failureMessage }) => [ruleName, failureMessage]),
	);
	const fieldListByKind = {
		header: specification.headerFieldList,
		node: specification.nodeLineFieldList,
		edge: specification.edgeLineFieldList,
	};

	const findProblems = ({ blockBuffer }) => {
		const basicProblems = makeProblemCollector();
		const ruleProblems = makeProblemCollector();

		const reportTo =
			({ addProblem }, ruleName) =>
			({ detail, where = '', count }) =>
				addProblem({
					ruleName,
					message: messageOf({ failureMessage: failureMessageByRule[ruleName], detail }),
					where,
					count,
				});
		const reportText = reportTo(basicProblems, textRuleName);
		const reportOrder = reportTo(basicProblems, orderRuleName);
		const reportUnreadable = reportTo(basicProblems, rewriteRuleName);

		const addFieldProblems = ({ line, lineNumber }) => {
			const fieldProblemList = checkFields({ fieldList: fieldListByKind[line.kind], value: line });
			fieldProblemList.forEach((problem) =>
				basicProblems.addProblem({ ...problem, where: `${placeOf({ line, lineNumber })}, ${problem.where}` }),
			);
			return fieldProblemList.length === 0;
		};

		// --------------------------------------------------
		// THE TEXT AS A WHOLE, THEN THE HEADER

		const textFaultList = findTextFaults({ blockBuffer });
		textFaultList.forEach((detail) => reportText({ detail }));
		if (textFaultList.length > 0) {
			return basicProblems.getProblemList();
		}

		const headerText = blockBuffer.toString('utf8', 0, blockBuffer.indexOf('\n'));
		const { line: header, fault: headerFault } = parseLine(headerText);
		if (headerFault || header?.kind !== 'header') {
			reportOrder({ detail: 'The first line is not a header.', where: 'line 1' });
			return basicProblems.getProblemList();
		}
		if (!addFieldProblems({ line: header, lineNumber: 1 })) {
			return basicProblems.getProblemList();
		}

		// --------------------------------------------------
		// EVERY LINE, THROUGH EVERY RULE

		const runningRuleList = foundRuleList.map(({ ruleName, settings, rule }) =>
			rule({ settings, specification, header, report: reportTo(ruleProblems, ruleName) }),
		);
		const lineCheckList = runningRuleList.map(({ checkLine }) => checkLine).filter(Boolean);
		const finishList = runningRuleList.map(({ finishBlock }) => finishBlock).filter(Boolean);

		const kindList = Object.keys(fieldListByKind);
		let previousKind = 'header';

		forEachLine({
			textBuffer: blockBuffer,
			onLine: ({ lineText, lineNumber }) => {
				const { line, fault } = parseLine(lineText);
				if (fault) {
					reportUnreadable({ detail: `It is not JSON: ${fault}.`, where: `line ${lineNumber}` });
					return;
				}
				const kind = line?.kind;
				if (!kindList.includes(kind)) {
					reportOrder({ detail: `There is no kind ${JSON.stringify(kind)}.`, where: `line ${lineNumber}` });
					return;
				}
				if (kindList.indexOf(kind) < kindList.indexOf(previousKind) || (kind === 'header' && lineNumber > 1)) {
					reportOrder({ detail: `A line of kind ${kind} comes too late.`, where: placeOf({ line, lineNumber }) });
					return;
				}
				previousKind = kind;
				if (lineNumber > 1 && !addFieldProblems({ line, lineNumber })) {
					return;
				}
				const where = placeOf({ line, lineNumber });
				lineCheckList.forEach((checkLine) => checkLine({ line, lineText, where }));
			},
		});

		const basicProblemList = basicProblems.getProblemList();
		if (basicProblemList.length > 0) {
			return basicProblemList;
		}
		finishList.forEach((finishBlock) => finishBlock());
		return ruleProblems.getProblemList();
	};

	const validate = ({ blockBuffer }, callback) => callback('', { problemList: findProblems({ blockBuffer }) });

	return { validate };
};

module.exports = { makeBlockValidator };
