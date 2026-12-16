'use strict';

// Every node is held by one edge, from the node that its parentId names, in which it is written. Every
// other edge is a written name that leads to a definition. The names are resolved again here, from
// what the graph says, and must give the same edges. An edge that nothing explains is unread.

const { addReferences } = require('../addReferences');
const { listReferences } = require('../listReferences');
const { makeNameResolver } = require('../makeNameResolver');
const { attributeOf, findNamespaces } = require('../readNames');

const ownerEdgeTypeList = [
	...['HAS_SUPPORT', 'HAS_CLASS', 'HAS_DEFINITION', 'HAS_PROPERTY', 'HAS_VALUE'],
	...['REFERENCES_TYPE', 'HAS_OPTION_SET'],
];
const heldByRootList = ['schema', 'globalComplexType'];

const describeEdge = ({ edgeType, fromStableId, toStableId, edgeProperties }) =>
	[edgeType, fromStableId, toStableId, ...Object.entries(edgeProperties).map((pair) => pair.join('=')).sort()].join('|');

const isReference = ({ edgeProperties }) => edgeProperties.referenceConstruct !== undefined;

// --------------------------------------------------
// THE EDGES THAT THE WRITTEN NAMES GIVE

const resolveAgain = ({ recordList, foreignNamespaceList }) => {
	const schemaFileByPath = new Map(
		recordList
			.filter(({ node }) => node.construct === 'schema')
			.map(({ filePath, node }) => [
				filePath,
				{
					filePath,
					targetNamespace: attributeOf(node, 'targetNamespace'),
					namespaceByPrefix: findNamespaces({ schemaAttributeList: node.attributeList }),
				},
			]),
	);
	const placedList = recordList
		.filter(({ filePath }) => schemaFileByPath.has(filePath))
		.map((record) => ({ ...record, schemaFile: schemaFileByPath.get(record.filePath) }));
	const lostFaultList = recordList
		.filter(({ filePath }) => !schemaFileByPath.has(filePath))
		.map(({ stableId, filePath }) => `${stableId} stands in ${filePath}, which has no node`);

	const { faultList: nameFaultList, resolveName } = makeNameResolver({ recordList: placedList, foreignNamespaceList });
	const referenceList = placedList.flatMap((record) =>
		[record.node, ...record.entryList].flatMap((node) =>
			listReferences({ node }).map((reference) => ({ node, schemaFile: record.schemaFile, record, ...reference })),
		),
	);
	const edgeList = [];
	const { faultList: referenceFaultList } = addReferences({
		referenceList,
		resolveName,
		graphKit: { addEdge: (edge) => edgeList.push(edge) },
	});
	return { edgeList, faultList: [...lostFaultList, ...nameFaultList, ...referenceFaultList] };
};

// --------------------------------------------------
// THE EDGE THAT HOLDS A NODE

const makeFindHolderFault = ({ nodeByStableId, rootStableId, ownerEdgeList }) => {
	const edgesByTarget = Map.groupBy(ownerEdgeList, ({ toStableId }) => toStableId);

	return ({ stableId, filePath, node }) => {
		const { parentId } = nodeByStableId.get(stableId).propertyByName;
		const holderEdgeList = edgesByTarget.get(stableId) || [];
		const holder = nodeByStableId.get(parentId)?.propertyByName;
		const isWrittenInHolder =
			parentId === rootStableId
				? heldByRootList.includes(node.construct)
				: holder?.schemaFile === filePath && node.locator.startsWith(`${holder.xsdLocator}/`);
		return isWrittenInHolder && holderEdgeList.length === 1 && holderEdgeList[0].fromStableId === parentId
			? []
			: [`${stableId}: one edge has to hold it, from ${parentId}, and it has to be written in that`];
	};
};

const readEdges = ({ statements, recordList, nodeByStableId, edgeList, rootStableId, foreignNamespaceList }) => {
	// the framework puts its own mark on every edge
	const plainEdgeList = edgeList.map(({ propertyByName: { provenanceTier, ...edgeProperties }, ...edge }) => ({
		...edge,
		edgeProperties,
	}));
	const isOwnerEdge = ({ edgeType, edgeProperties }) =>
		ownerEdgeTypeList.includes(edgeType) && Object.keys(edgeProperties).length === 0;

	const resolved = resolveAgain({ recordList, foreignNamespaceList });
	const expectedEdges = new Set(resolved.edgeList.map(describeEdge));
	const foundEdges = new Set(plainEdgeList.filter(isReference).map(describeEdge));

	plainEdgeList
		.filter((edge) => !isOwnerEdge(edge) && !expectedEdges.has(describeEdge(edge)))
		.forEach((edge) => statements.addUnread(describeEdge(edge)));

	const findHolderFault = makeFindHolderFault({
		nodeByStableId,
		rootStableId,
		ownerEdgeList: plainEdgeList.filter(isOwnerEdge),
	});
	return {
		faultList: [
			...resolved.faultList,
			...[...expectedEdges].filter((edgeText) => !foundEdges.has(edgeText)).map((edgeText) => `the edge ${edgeText} is missing`),
			...recordList.flatMap(findHolderFault),
		],
	};
};

module.exports = { readEdges };
