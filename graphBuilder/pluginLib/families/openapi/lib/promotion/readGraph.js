'use strict';

const collectStatements = require('./collectStatements');
const placeNodes = require('./placeNodes');
const makeReadNodeProperties = require('./readNodeProperties');

// Nodes and edges that the program adds for its own use.
const ownRoleList = ['DmeStandardRoot', 'DmeEmbedText', 'HubReference', 'HubDefinition'];
const sourceRoleList = ['DmeClass', 'DmeProperty', 'DmeOptionSet', 'DmeOptionValue'];
const readEdgePropertyNameList = ['locator'];
const derivedEdgePropertyNameList = ['provenanceTier', 'referenceConstruct'];
const knownEdgePropertyNameList = [...readEdgePropertyNameList, ...derivedEdgePropertyNameList];

// What a graph says, as statements of the kind the source gives. What no rule reads becomes a statement too, and the source
// has none like it.
const makeReadGraph = ({ addStatement, openapiProfile, keywordTableByPosition, stableUriPropertyName }) => {
	const readNodeProperties = makeReadNodeProperties({ openapiProfile, keywordTableByPosition, stableUriPropertyName });

	// With $ref, a locator ends in the keyword itself. Without, it is the place where a copy stood.
	const referencePointer = ({ locator }) =>
		openapiProfile.sourceLayout === 'referencedSingleFile' ? locator : `${locator}/$ref`;

	// --------------------------------------------------
	// NODES

	const readMember = ({ statements, node, place: { schemaName, pointer } }) => {
		const { name, enumName } = node.propertyByName;
		statements.addValue({ schemaName, pointer: `${pointer}/enum/*`, value: name });
		if (enumName !== undefined) {
			statements.addValue({ schemaName, pointer: `${pointer}/enumNames@${JSON.stringify(name)}`, value: enumName });
		}
	};

	const isDeclared = ({ node, place }) => node.role === 'DmeProperty' || place.pointer === '';

	const readNode = ({ statements, node, placeOf, isHolder }) => {
		const countBefore = statements.statementByKey.size;
		if (!sourceRoleList.includes(node.role)) {
			statements.addUnread(node.stableId, node.role, 'no rule reads this role');
			return;
		}
		const place = placeOf(node);
		if (!place) {
			statements.addUnread(node.stableId, node.role, 'no path leads from the root to this node');
			return;
		}
		if (node.role === 'DmeOptionValue') {
			readMember({ statements, node, place });
		} else if (isDeclared({ node, place })) {
			statements.addDeclared(place);
		}
		const ownerPointer = place.pointer.slice(0, place.pointer.lastIndexOf('/properties/'));
		readNodeProperties({ statements, node, place, ownerPlace: { ...place, pointer: ownerPointer } });
		if (statements.statementByKey.size === countBefore && !isHolder(node)) {
			statements.addUnread(node.stableId, node.role, 'this node says nothing');
		}
	};

	// --------------------------------------------------
	// EDGES

	const describeEdge = ({ edgeType, fromStableId, toStableId }) => [edgeType, fromStableId, toStableId];

	const readEdge = ({ statements, edge, nodeByStableId, placeOf, isOwnerEdge }) => {
		const { edgeType, fromStableId, toStableId, propertyByName } = edge;

		Object.keys(propertyByName)
			.filter((propertyName) => !knownEdgePropertyNameList.includes(propertyName))
			.forEach((propertyName) =>
				statements.addUnread(...describeEdge(edge), propertyName, JSON.stringify(propertyByName[propertyName]))
			);
		if (isOwnerEdge(edge)) {
			return;
		}
		const ownerPlace = edgeType === 'REFERENCES' && placeOf(nodeByStableId.get(fromStableId));
		if (!ownerPlace) {
			statements.addUnread(...describeEdge(edge));
			return;
		}
		statements.addValue({
			schemaName: ownerPlace.schemaName,
			pointer: `${ownerPlace.pointer}${referencePointer(propertyByName)}`,
			value: `#/components/schemas/${nodeByStableId.get(toStableId).propertyByName.name}`,
		});
	};

	// --------------------------------------------------
	// THE GRAPH

	return ({ nodeList, edgeList }) => {
		const statements = collectStatements({ addStatement });
		const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));
		const looseEdge = edgeList.find(
			({ fromStableId, toStableId }) => !nodeByStableId.has(fromStableId) || !nodeByStableId.has(toStableId)
		);
		if (looseEdge) {
			return { ...statements, faultList: [`the edge ${describeEdge(looseEdge).join(' ')} leads nowhere`] };
		}

		const rootStableIdSet = new Set(
			nodeList.filter(({ role }) => role === 'DmeStandardRoot').map(({ stableId }) => stableId)
		);
		const isOwnEdge = ({ fromStableId, toStableId }) =>
			[fromStableId, toStableId].some(
				(stableId) => !rootStableIdSet.has(stableId) && ownRoleList.includes(nodeByStableId.get(stableId).role)
			);
		const sourceEdgeList = edgeList.filter((edge) => !isOwnEdge(edge));
		const { placeOf, isOwnerEdge, isHolder, spareEdgeList } = placeNodes({
			nodeByStableId,
			edgeList: sourceEdgeList,
			rootStableIdSet,
		});

		nodeList
			.filter(({ role }) => !ownRoleList.includes(role))
			.forEach((node) => readNode({ statements, node, placeOf, isHolder }));
		sourceEdgeList.forEach((edge) => readEdge({ statements, edge, nodeByStableId, placeOf, isOwnerEdge }));
		spareEdgeList.forEach((edge) => statements.addUnread(...describeEdge(edge), 'this node is held already'));
		return statements;
	};
};

module.exports = makeReadGraph;
