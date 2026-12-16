'use strict';

const shownLimit = 100;

// Puts each statement in one of four classes. The source may say that it leaves a statement out; the graph may not.
const classify = ({ sourceStatement, graphStatement }) => {
	if (!sourceStatement) {
		return 'invented';
	}
	if (!graphStatement) {
		return sourceStatement.omittedKind ? 'explicitlyOmitted' : 'lost';
	}
	return sourceStatement.valueText === graphStatement.valueText ? 'matched' : 'lost';
};

const describeStatement = ({ statementKey, sourceStatement = {}, graphStatement = {} }) => ({
	statementKey,
	...(sourceStatement.valueText !== undefined && { sourceValueText: sourceStatement.valueText }),
	...(graphStatement.valueText !== undefined && { graphValueText: graphStatement.valueText }),
	...((sourceStatement.sourceLocation || graphStatement.sourceLocation) && {
		sourceLocation: sourceStatement.sourceLocation || graphStatement.sourceLocation,
	}),
});

// What the publisher's source says beside what the graph says. Two Maps in, numbers and the first hundred of each fault out.
const compareStatements = ({ sourceStatementByKey, graphStatementByKey }) => {
	const countByClass = { matched: 0, invented: 0, lost: 0, explicitlyOmitted: 0 };
	const faultListByClass = { invented: [], lost: [] };
	const explicitlyOmittedByKind = {};

	new Set([...sourceStatementByKey.keys(), ...graphStatementByKey.keys()]).forEach((statementKey) => {
		const sourceStatement = sourceStatementByKey.get(statementKey);
		const graphStatement = graphStatementByKey.get(statementKey);
		const className = classify({ sourceStatement, graphStatement });
		const faultList = faultListByClass[className];

		countByClass[className] += 1;
		if (className === 'explicitlyOmitted') {
			const { omittedKind } = sourceStatement;
			explicitlyOmittedByKind[omittedKind] = (explicitlyOmittedByKind[omittedKind] || 0) + 1;
		}
		if (faultList && faultList.length < shownLimit) {
			faultList.push(describeStatement({ statementKey, sourceStatement, graphStatement }));
		}
	});

	return {
		// A comparison in which nothing was the same on both sides has shown nothing.
		roundTripClean: countByClass.invented === 0 && countByClass.lost === 0 && countByClass.matched > 0,
		sourceStatementCount: sourceStatementByKey.size,
		graphStatementCount: graphStatementByKey.size,
		matchedTotal: countByClass.matched,
		inventedTotal: countByClass.invented,
		lostTotal: countByClass.lost,
		explicitlyOmittedTotal: countByClass.explicitlyOmitted,
		explicitlyOmittedByKind,
		inventedList: faultListByClass.invented,
		lostList: faultListByClass.lost,
	};
};

module.exports = { compareStatements };
