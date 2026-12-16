'use strict';

// What the edges of the graph say, as a list of { statementKey, statement }:
//
//     what is part of what        from the edges of the tree, and not from what a node says of its owner
//     the members of a domain or an interchange, and what is said of each there
//     which construct is meant    where a property, a subclass, an extension or a subdomain names one
//
// Both ends are told by what they are, so an edge that leads to the wrong one shows as lost and invented.

const { ownerEdgeTypeList, nameEdgeTypeList, optionSetEdgeType, memberEdgeType } = require('./graphProperties.json');
const { constructTypeListByFamily } = require('../graph/references.json');
const { modelPlace, sayMember, sayPartOf, sayLeadsTo, sayUnread } = require('./statementForms');

const rootRole = 'DmeStandardRoot';

// A domain leads to its members, but a subdomain leads to its domain by the same edge, and an extended interchange too.
const ownKindList = ['domain', 'interchange'];

const familyByConstructType = new Map(
	Object.entries(constructTypeListByFamily).flatMap(([family, typeList]) => typeList.map((constructType) => [constructType, family])),
);

const listEdgeStatements = ({ edgeList, nodeByStableId, placeByStableId }) => {
	const placeOf = (stableId) => (nodeByStableId.get(stableId).role === rootRole ? modelPlace : placeByStableId.get(stableId));

	const sayLink = ({ from, to, edge: { fromStableId, propertyByName = {} } }) => {
		const place = placeOf(fromStableId);
		const { constructType, name } = to.propertyByName;
		const isMember = from.role === 'DmeSupport' && !ownKindList.includes(constructType);
		return isMember
			? sayMember({
					place,
					memberName: name,
					memberNamespace: propertyByName.itemNamespaceQualifier,
					metaEdId: propertyByName.itemMetaEdId,
					componentKind: propertyByName.componentKind,
				})
			: [sayLeadsTo({ place, family: familyByConstructType.get(constructType) || constructType, constructName: name })];
	};

	const sayMeaning = (edge) => {
		const { fromStableId, edgeType, toStableId } = edge;
		const [from, to] = [fromStableId, toStableId].map((stableId) => nodeByStableId.get(stableId));
		if (ownerEdgeTypeList.includes(edgeType)) {
			return [sayPartOf({ place: placeOf(toStableId), ownerPlace: placeOf(fromStableId) })];
		}
		if (from.role === rootRole && edgeType === optionSetEdgeType) {
			return [];
		}
		return from.role !== rootRole && nameEdgeTypeList.includes(edgeType) && to.propertyByName.constructType
			? sayLink({ from, to, edge })
			: [sayUnread(`${fromStableId} ${edgeType} ${toStableId}`)];
	};

	const sayUnreadProperties = ({ fromStableId, edgeType, toStableId, propertyByName = {} }) => {
		const { componentKind, itemMetaEdId, itemNamespaceQualifier, provenanceTier, ...others } = propertyByName;
		const unreadByName = edgeType === memberEdgeType ? others : { ...others, componentKind, itemMetaEdId, itemNamespaceQualifier };
		return Object.entries(unreadByName)
			.filter(([, found]) => found !== undefined)
			.map(([name, found]) => sayUnread(`${fromStableId} ${edgeType} ${toStableId}`, name, JSON.stringify(found)));
	};

	// Option sets hang from the properties that use them, and from the root when none does. Either way they are part of the model.
	const hangingOptionSetIds = new Set(
		edgeList.filter(({ edgeType }) => edgeType === optionSetEdgeType).map(({ toStableId }) => toStableId),
	);

	return [
		...edgeList.flatMap((edge) => [...sayMeaning(edge), ...sayUnreadProperties(edge)]),
		...[...hangingOptionSetIds].map((stableId) => sayPartOf({ place: placeOf(stableId), ownerPlace: modelPlace })),
	];
};

module.exports = { listEdgeStatements };
