'use strict';

// What the graph says, as statements of the kind the source gives. A property or an edge that no rule
// reads becomes a statement too, and the source has none like it.

const makeFindDerivedFaults = require('./findDerivedFaults');
const { readEdges } = require('./readEdges');
const { rebuildConstructs } = require('./rebuildConstructs');
const { constructByName } = require('../schemaConstructs.json');

// Nodes that the program adds for its own use.
const ownRoleList = ['DmeStandardRoot', 'DmeEmbedText', 'HubReference', 'HubDefinition'];

// Read by rebuildConstructs.js, or checked by findDerivedFaults.js and readEdges.js.
const readPropertyNameList = [
	...['name', 'xsdConstruct', 'xsdLocator', 'schemaFile', 'xsdStructureList', 'parentId'],
	...['description', 'contextText', 'optionValueNameList', 'owningTypeDescription'],
];
// What the program derives. The source can't be asked for it.
const derivedPropertyNameList = ['searchText', 'path', 'depth', 'crossRefs'];
const filePropertyNameList = ['schemaAttributeList', 'schemaSetNameList', 'targetNamespace'];

const makeReadGraph = ({ collectStatements, stableUriPropertyName, foreignNamespaceList }) => {
	const ignoredNames = new Set([...readPropertyNameList, ...derivedPropertyNameList, stableUriPropertyName]);

	const addRecordStatements = ({ statements, record, graphNode }) => {
		const { stableId, filePath, node, entryList, commentList } = record;
		const isFile = node.construct === 'schema';
		if (isFile) {
			statements.addFile({ filePath });
		}
		[node, ...entryList].forEach((construct) => statements.addTag({ filePath, ...construct }));
		commentList.forEach(({ locator, commentIndex, beforeChildIndex, placement, commentText }) =>
			statements.addComment({ filePath, locator, commentIndex, commentPlace: placement || beforeChildIndex, commentText }),
		);

		const carriedNameList = isFile ? filePropertyNameList : Object.values(constructByName[node.construct].propertyByAttribute);
		Object.entries(graphNode.propertyByName)
			.filter(([propertyName]) => !ignoredNames.has(propertyName) && !carriedNameList.includes(propertyName))
			.forEach(([propertyName, value]) => statements.addUnread(stableId, propertyName, JSON.stringify(value)));
	};

	return ({ nodeList, edgeList }) => {
		const statements = collectStatements();
		const { statementByKey, faultList } = statements;
		const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));

		const looseEdge = edgeList.find(
			({ fromStableId, toStableId }) => !nodeByStableId.has(fromStableId) || !nodeByStableId.has(toStableId),
		);
		if (looseEdge) {
			const { edgeType, fromStableId, toStableId } = looseEdge;
			return { statementByKey, faultList: [`the edge ${edgeType} ${fromStableId} ${toStableId} leads nowhere`] };
		}

		const rebuiltList = nodeList
			.filter(({ role }) => !ownRoleList.includes(role))
			.map((node) => rebuildConstructs({ node }));
		const recordList = rebuiltList.filter(({ record }) => record).map(({ record }) => record);
		recordList.forEach((record) =>
			addRecordStatements({ statements, record, graphNode: nodeByStableId.get(record.stableId) }),
		);

		const rootList = nodeList.filter(({ role }) => role === 'DmeStandardRoot');
		const isOwnEdge = ({ fromStableId, toStableId }) =>
			[fromStableId, toStableId].some((stableId) => {
				const { role } = nodeByStableId.get(stableId);
				return role !== 'DmeStandardRoot' && ownRoleList.includes(role);
			});
		const { faultList: edgeFaultList } = readEdges({
			statements,
			recordList,
			nodeByStableId,
			edgeList: edgeList.filter((edge) => !isOwnEdge(edge)),
			rootStableId: rootList[0]?.stableId,
			foreignNamespaceList,
		});
		const findDerivedFaults = makeFindDerivedFaults({ nodeByStableId, edgeList });

		faultList.push(
			...rebuiltList.filter(({ fault }) => fault).map(({ fault }) => fault),
			...(rootList.length === 1 ? [] : [`the graph has ${rootList.length} roots`]),
			...edgeFaultList,
			...recordList.flatMap((record) => findDerivedFaults({ record })),
		);
		return { statementByKey, faultList };
	};
};

module.exports = makeReadGraph;
