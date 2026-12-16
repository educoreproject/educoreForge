'use strict';

// For the small tests of promotion plugins: a graph typed by hand, and what the comparison finds.

const { compareStatements } = require('../../../toolLib/promotion/lib/compareStatements');

const makeNode = ({ stableId, role, labels = [], ...propertyByName }) => ({ stableId, role, labels, propertyByName });

// 'a HAS_CLASS b' as an edge
const makeEdge = (text, propertyByName) => {
	const [fromStableId, edgeType, toStableId] = text.split(' ');
	return { edgeType, fromStableId, toStableId, propertyByName: { provenanceTier: 'structural', ...propertyByName } };
};

// the graph with one node changed; a property that is undefined is taken away
const changeNode = ({ nodeList, ...others }, stableId, changedByName) => ({
	...others,
	nodeList: nodeList.map((node) =>
		node.stableId === stableId
			? { ...node, propertyByName: JSON.parse(JSON.stringify({ ...node.propertyByName, ...changedByName })) }
			: node
	),
});

const compareSides = ({ source, graph }) => {
	const { lostList, inventedList, explicitlyOmittedTotal } = compareStatements({
		sourceStatementByKey: source.statementByKey,
		graphStatementByKey: graph.statementByKey,
	});
	const listKeys = (statementList) => statementList.map(({ statementKey }) => statementKey).sort();
	return {
		faultList: [...source.faultList, ...graph.faultList],
		lostList: listKeys(lostList),
		inventedList: listKeys(inventedList),
		leftOutCount: explicitlyOmittedTotal,
	};
};

module.exports = { makeNode, makeEdge, changeNode, compareSides };
