'use strict';

const { isUtf8 } = require('buffer');
const { checkFields } = require('../lib/checkFields');
const { findRules, checkStructure } = require('../lib/runRules');
const specification = require('./savedDecisions.specification.json');

const { partNameList, headerFieldList, judgeFieldList, ruleList } = specification;

const recordFieldList = specification.recordFieldList.map((entry) =>
	entry.fieldName === 'judge' ? { ...entry, fieldList: judgeFieldList } : entry,
);

const fieldList = [
	{ fieldName: 'header', valueType: 'object', required: true, fieldList: headerFieldList },
	{ fieldName: 'decisionRecordList', valueType: 'objectList', required: true, fieldList: recordFieldList },
	{ fieldName: 'refusalList', valueType: 'objectList', required: true },
];

const partsRuleName = 'threePartsInOrder';
const partsMessage = ruleList.find(({ ruleName }) => ruleName === partsRuleName).failureMessage;
const foundRuleList = findRules({ ruleList, structureFolder: __dirname });

const parseParts = ({ decisionText }) => {
	try {
		const parts = JSON.parse(decisionText);
		const nameList = Object.keys(parts || {});
		return JSON.stringify(nameList) === JSON.stringify(partNameList)
			? { parts, fault: '' }
			: { fault: `Its parts are ${nameList.join(', ') || 'missing'}.` };
	} catch (err) {
		return { fault: `It is not JSON: ${err.message}.` };
	}
};

const findProblems = ({ decisionBuffer }) => {
	const decisionText = decisionBuffer.toString('utf8');
	const { parts, fault } = isUtf8(decisionBuffer) ? parseParts({ decisionText }) : { fault: 'It is not UTF-8.' };
	if (fault) {
		return [{ ruleName: partsRuleName, message: `${partsMessage} ${fault}`, where: '', count: 1 }];
	}
	return checkStructure({
		fieldProblemList: checkFields({ fieldList, value: parts }),
		foundRuleList,
		structure: { ...parts, decisionText },
		specification,
	});
};

// validate({ decisionBuffer }, callback) -> { problemList }
const validate = ({ decisionBuffer }, callback) => callback('', { problemList: findProblems({ decisionBuffer }) });

module.exports = { validate };
