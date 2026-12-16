'use strict';

// What the graph says, as statements: every value of every use case, rebuilt, and then whatever in
// the graph the rebuilding had no use for.

const { addDocument } = require('./addDocument');
const derivedNames = require('./derivedNames.json');
const { listUnfoundedInverses } = require('./listUnfoundedInverses');
const { makeRebuilders } = require('./makeRebuilders');
const { openGraph } = require('./openGraph');
const { rebuildUseCase } = require('./rebuildUseCase');

// The root says which release this is. Its edges lead to every node, and say no more than that.
const rootRole = 'DmeStandardRoot';

const findDerivedNames = ({ role }) => {
	const { nodePropertyNameList, referencePropertyNameList, edgePropertyNameList } = derivedNames;
	if (!role) {
		return edgePropertyNameList;
	}
	return ['DmeExternalReference', 'DmeDataReference'].includes(role)
		? [...nodePropertyNameList, ...referencePropertyNameList]
		: nodePropertyNameList;
};

const readGraphStatements = ({ nodeList, edgeList, stableUriPropertyName, addStatement }) => {
	const statementByKey = new Map();
	const rootIds = new Set(nodeList.filter(({ role }) => role === rootRole).map(({ stableId }) => stableId));
	const graph = openGraph({
		nodeList: nodeList.filter(({ stableId }) => !rootIds.has(stableId)),
		edgeList: edgeList.filter(({ fromStableId }) => !rootIds.has(fromStableId)),
		findDerivedNames: (reader) => [...findDerivedNames(reader), stableUriPropertyName],
	});
	const rebuilders = makeRebuilders({ graph });

	const documentFaultList = nodeList
		.filter(({ role }) => role === 'DmeUseCase')
		.map(({ stableId }) => rebuildUseCase({ caseStableId: stableId, graph, rebuilders }))
		.flatMap((document) => addDocument({ document, statementByKey, addStatement }));
	const unfoundedList = listUnfoundedInverses({ edgeList }).map(
		({ fromStableId, edgeType, toStableId }) => `edge|${fromStableId} ${edgeType} ${toStableId}|edgeOrigin|"derivedInverse"`,
	);
	const unreadFaultList = [...graph.listUnread(), ...unfoundedList].map((text) =>
		addStatement({ statementByKey, statementKey: `unread|${text}`, statement: {} }),
	);

	return { statementByKey, faultList: [...documentFaultList, ...unreadFaultList].filter(Boolean) };
};

module.exports = { readGraphStatements };
