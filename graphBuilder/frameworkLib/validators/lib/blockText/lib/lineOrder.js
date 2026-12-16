'use strict';

// The order of the lines in a block. Strings are compared as JavaScript compares them, never by a
// language's rules.

const { edgeToLine } = require('./lineForms');

// A specification names a sort field by its place on the line; this is the same field in memory.
const edgeFieldNameBySortName = {
	type: 'edgeType',
	'fromRef.id': 'fromStableId',
	'toRef.id': 'toStableId',
	'fromRef.source': 'fromSourceName',
	'toRef.source': 'toSourceName',
};

const compareText = (first, second) => (first < second ? -1 : first > second ? 1 : 0);

const edgeSortNameList = ({ header, specification }) => {
	const { producerRuleTable, ruleList } = specification;
	return producerRuleTable
		? producerRuleTable[header.producer].edgeSortKeyList
		: ruleList.find(({ ruleName }) => ruleName === 'edgesAreSorted').settings.sortKeyList;
};

const sortNodes = ({ nodeList }) =>
	[...nodeList].sort((first, second) => compareText(first.stableId, second.stableId));

const sortEdges = ({ edgeList, header, specification }) => {
	const fieldNameList = edgeSortNameList({ header, specification }).map(
		(sortName) => edgeFieldNameBySortName[sortName],
	);
	const lineText = (edge) => JSON.stringify(edgeToLine({ edge }));

	return [...edgeList].sort((first, second) => {
		const decidingFieldName = fieldNameList.find((fieldName) => first[fieldName] !== second[fieldName]);
		return decidingFieldName
			? compareText(first[decidingFieldName], second[decidingFieldName])
			: compareText(lineText(first), lineText(second));
	});
};

module.exports = { compareText, edgeSortNameList, sortNodes, sortEdges };
