'use strict';

// What the graph says of the Ed-Fi model, as a list of { statementKey, statement }.
//
// What nothing here reads is a statement too. The source says no such thing, so it counts as
// invented. That is also how a value of another standard would show, on a node of this one.

const { derivedPropertyNameList, memberEdgeType, derivedEdgeTypeList } = require('./graphProperties.json');
const { openNode } = require('./openNode');
const { placeOfConstruct, sayOne, sayMember } = require('./statementForms');

const ownRoleList = ['DmeStandardRoot', 'DmeEmbedText'];
const embedEdgeType = 'EMBEDS_TEXT_OF';

// Where a node names things of other standards. Ed-Fi's files name none.
const namesNoOther = ([propertyName, found]) => propertyName === 'crossRefs' && found === '[]';

const sayUnread = (...partList) => ({ statementKey: ['unread', ...partList].join('|'), statement: {} });

const listGraphStatements = ({ nodeList, edgeList, stableUriPropertyName }) => {
	const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));

	// --------------------------------------------------
	// NODES

	const sayNode = (node) => {
		const { place, predicateByName, readNameList, statementList } = openNode({ node, nodeByStableId });
		const knownNames = new Set([...derivedPropertyNameList, ...readNameList, stableUriPropertyName]);

		const entryList = Object.entries(node.propertyByName).filter((entry) => !namesNoOther(entry));

		const sayProperty = ([propertyName, found]) => {
			if (predicateByName[propertyName]) {
				return [sayOne({ place, predicate: predicateByName[propertyName], object: found })];
			}
			return knownNames.has(propertyName) ? [] : [sayUnread(node.stableId, propertyName, JSON.stringify(found))];
		};
		return [...statementList, ...entryList.flatMap(sayProperty)];
	};

	// --------------------------------------------------
	// EDGES
	//
	// Only the edges from a domain or an interchange to its members say something that no node says.

	// An edge to one of these goes to the parent of a subdomain or to the interchange that is extended.
	const ownKindList = ['domain', 'interchange'];

	const sayEdge = ({ fromStableId, edgeType, toStableId, propertyByName = {} }) => {
		const [from, to] = [fromStableId, toStableId].map((stableId) => nodeByStableId.get(stableId));
		const { componentKind, itemMetaEdId, itemNamespaceQualifier, provenanceTier, ...unreadProperties } = propertyByName;
		const edgeText = `${fromStableId} ${edgeType} ${toStableId}`;
		const isMember =
			edgeType === memberEdgeType && from.role === 'DmeSupport' && !ownKindList.includes(to.propertyByName.constructType);
		const isKnown = edgeType === memberEdgeType || derivedEdgeTypeList.includes(edgeType);
		const memberStatementList = isMember
			? sayMember({
					place: placeOfConstruct({ constructType: from.propertyByName.constructType, constructName: from.propertyByName.name }),
					memberName: to.propertyByName.name,
					memberNamespace: itemNamespaceQualifier,
					metaEdId: itemMetaEdId,
					componentKind,
				})
			: [];
		return [
			...memberStatementList,
			...(isKnown ? [] : [sayUnread(edgeText)]),
			...Object.entries(unreadProperties).map(([name, found]) => sayUnread(edgeText, name, JSON.stringify(found))),
		];
	};

	return [
		...nodeList.filter(({ role }) => !ownRoleList.includes(role)).flatMap(sayNode),
		...edgeList.filter(({ edgeType }) => edgeType !== embedEdgeType).flatMap(sayEdge),
	];
};

module.exports = { listGraphStatements };
