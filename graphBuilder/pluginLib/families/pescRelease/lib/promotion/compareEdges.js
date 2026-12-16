'use strict';

// Every edge says what some property says too: whose child a node is, or which definition a name
// means. So the nodes give the edges that have to be there. One that is missing is a fault, and one
// that nothing explains is unread.

const { ownerOfDefinitionByNodeKind } = require('../graph/nodeKinds.json');

const xmlSchemaNamespace = 'http://www.w3.org/2001/XMLSchema';
const typeKindList = ['type', 'codeList', 'dataType'];
const ownerEdgeTypeByNodeKind = {
	...{ release: 'HAS_SUPPORT', file: 'HAS_SUPPORT', code: 'HAS_VALUE', occurrence: 'HAS_CHILD' },
	...{ localElement: 'HAS_PROPERTY', attribute: 'HAS_PROPERTY' },
};

const describeEdge = ({ edgeType, fromStableId, toStableId, derivationVariety }) =>
	[edgeType, fromStableId, toStableId, ...(derivationVariety ? [derivationVariety] : [])].join('|');

const typeEdgeTypeFor = ({ nodeKind }) => (nodeKind === 'codeList' ? 'HAS_OPTION_SET' : 'REFERENCES_TYPE');

const compareEdges = ({ knownNodeList, definitionList, ownStableIds, rootStableId, edgeList }) => {
	const faultList = [];
	const nameOf = ({ propertyByName }) => `${propertyByName.targetNamespace}#${propertyByName.name}`;
	const indexByName = (nodeList) => new Map(nodeList.map((node) => [nameOf(node), node]));
	const typeByName = indexByName(definitionList.filter(({ nodeKind }) => typeKindList.includes(nodeKind)));
	const elementByName = indexByName(definitionList.filter(({ nodeKind }) => nodeKind === 'element'));
	const fileByName = new Map(
		knownNodeList.filter(({ nodeKind }) => nodeKind === 'file').map((node) => [node.propertyByName.sourceFileName, node]),
	);

	// --------------------------------------------------
	// THE EDGES THAT ONE NODE ASKS FOR

	const listOwnerEdges = (node) => {
		const { stableId, nodeKind, propertyByName, isDefinition } = node;
		if (isDefinition) {
			const { owner, edgeType } = ownerOfDefinitionByNodeKind[nodeKind];
			const fromStableId = owner === 'root' ? rootStableId : fileByName.get(propertyByName.sourceFileName)?.stableId;
			return [{ edgeType, fromStableId, toStableId: stableId }];
		}
		const edgeType = ownerEdgeTypeByNodeKind[nodeKind] || typeEdgeTypeFor(node);
		return [{ edgeType, fromStableId: propertyByName.parentId, toStableId: stableId }];
	};

	// The name of a declaration is at the end of its path, and its occurrences' IDs start with its own.
	const listInstanceEdges = ({ stableId, nodeKind, propertyByName }) =>
		nodeKind === 'occurrence'
			? [{ edgeType: 'HAS_INSTANCE', fromStableId: stableId.slice(0, -`/at/${propertyByName.contextPath}`.length), toStableId: stableId }]
			: [];

	const listNameEdges = ({ node, qualifiedName, targetByName, describeTarget }) => {
		if (!qualifiedName || qualifiedName.startsWith(`${xmlSchemaNamespace}#`)) {
			return [];
		}
		const target = targetByName.get(qualifiedName);
		if (!target) {
			faultList.push(`${node.stableId}: the graph has no ${qualifiedName}`);
			return [];
		}
		return [{ ...describeTarget(target), fromStableId: node.stableId, toStableId: target.stableId }];
	};

	const listReferenceEdges = (node) => {
		const { typeQName, baseTypeQName, derivationVariety, substitutionGroupQName } = node.propertyByName;
		return [
			...listNameEdges({
				node,
				qualifiedName: typeQName,
				targetByName: typeByName,
				describeTarget: (target) => ({ edgeType: typeEdgeTypeFor(target) }),
			}),
			...listNameEdges({
				node,
				qualifiedName: baseTypeQName,
				targetByName: typeByName,
				describeTarget: () => ({ edgeType: 'SUBCLASS_OF', derivationVariety }),
			}),
			...listNameEdges({
				node,
				qualifiedName: substitutionGroupQName,
				targetByName: elementByName,
				describeTarget: () => ({ edgeType: 'REFERENCES' }),
			}),
		];
	};

	// --------------------------------------------------
	// AGAINST THOSE THERE ARE

	const expectedEdges = new Set(
		knownNodeList
			.flatMap((node) => [...listOwnerEdges(node), ...listInstanceEdges(node), ...listReferenceEdges(node)])
			.map(describeEdge),
	);

	// A content model names a group by its name alone. writeSchemaFiles finds the group by this edge, and
	// the source says whether it is the right one.
	const groupNameByStableId = new Map(
		definitionList.filter(({ nodeKind }) => nodeKind === 'group').map((node) => [node.stableId, node.propertyByName.name]),
	);
	const nodeByStableId = new Map(knownNodeList.map((node) => [node.stableId, node]));
	const isGroupEdge = ({ edgeType, fromStableId, toStableId }) => {
		const shapeText = nodeByStableId.get(fromStableId)?.propertyByName.contentModelShape || '';
		const groupName = groupNameByStableId.get(toStableId);
		return edgeType === 'REFERENCES' && groupName !== undefined && new RegExp(`"groupRef":"([^":]*:)?${groupName}"`).test(shapeText);
	};

	const releaseEdgeList = edgeList
		.filter(({ fromStableId, toStableId }) => ![fromStableId, toStableId].some((id) => id !== rootStableId && ownStableIds.has(id)))
		.map(({ propertyByName: { provenanceTier, derivationVariety, ...otherProperties }, ...edge }) => ({
			...edge,
			derivationVariety,
			otherProperties,
		}));
	const foundEdges = new Set(releaseEdgeList.map(describeEdge));
	const isExplained = (edge) =>
		Object.keys(edge.otherProperties).length === 0 && (expectedEdges.has(describeEdge(edge)) || isGroupEdge(edge));

	// A definition is below the root, but a code list is below the one element that uses it, if it is one.
	const usersByCodeList = Map.groupBy(
		releaseEdgeList.filter(({ edgeType }) => edgeType === 'HAS_OPTION_SET'),
		({ toStableId }) => toStableId,
	);
	const findParentFault = ({ stableId, propertyByName }) => {
		const [onlyUser, ...otherUsers] = new Set((usersByCodeList.get(stableId) || []).map(({ fromStableId }) => fromStableId));
		const expectedParentId = onlyUser && otherUsers.length === 0 ? onlyUser : rootStableId;
		return propertyByName.parentId === expectedParentId ? [] : [`${stableId}: its parent has to be ${expectedParentId}`];
	};

	return {
		unreadList: releaseEdgeList
			.filter((edge) => !isExplained(edge))
			.map((edge) => `${describeEdge(edge)}|${JSON.stringify(edge.otherProperties)}`),
		faultList: [
			...faultList,
			...[...expectedEdges].filter((edgeText) => !foundEdges.has(edgeText)).map((edgeText) => `the edge ${edgeText} is missing`),
			...[...Map.groupBy(releaseEdgeList, describeEdge)]
				.filter(([, sameEdgeList]) => sameEdgeList.length > 1)
				.map(([edgeText]) => `the edge ${edgeText} is there more than once`),
			...definitionList.flatMap(findParentFault),
		],
	};
};

module.exports = { compareEdges };
