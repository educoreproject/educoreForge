'use strict';

// The graph as a tree: every node but the root has one owner. It remembers what was read of a node,
// and whatever nobody read becomes a statement. The source has none like it.

const ownerEdgeTypeByRole = {
	DmeClass: 'HAS_CLASS',
	DmeProperty: 'HAS_PROPERTY',
	DmeOptionSet: 'HAS_OPTION_SET',
	DmeOptionValue: 'HAS_VALUE',
	DmeSupport: 'HAS_SUPPORT',
};
// These hang from the root and from nothing else.
const rootedRoleList = ['DmeClass', 'DmeSupport'];
const rootRole = 'DmeStandardRoot';
const searchRole = 'DmeEmbedText';

// What the program adds. The source can't be asked for it.
const derivedNameList = ['searchText', 'parentId', 'path', 'depth', 'crossRefs', 'owningName'];
const derivedEdgeNameList = ['provenanceTier', 'locator'];

const openGraph = ({ nodeList: everyNodeList, edgeList: everyEdgeList, stableUriPropertyName, say }) => {
	// The texts for searching repeat names and descriptions.
	const searchIds = new Set(everyNodeList.filter(({ role }) => role === searchRole).map(({ stableId }) => stableId));
	const nodeList = everyNodeList.filter(({ stableId }) => !searchIds.has(stableId));
	const edgeList = everyEdgeList.filter(({ fromStableId, toStableId }) => !searchIds.has(fromStableId) && !searchIds.has(toStableId));

	const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));
	const readNamesByNode = new Map(nodeList.map((node) => [node, new Set([...derivedNameList, stableUriPropertyName])]));
	const ownerByNode = new Map();
	const referenceList = [];

	const sayUnread = (...partList) => say(['unread', ...partList]);

	const read = (node, propertyName) => {
		readNamesByNode.get(node).add(propertyName);
		return node.propertyByName[propertyName];
	};

	edgeList.forEach(({ edgeType, fromStableId, toStableId, propertyByName = {} }) => {
		const [from, to] = [fromStableId, toStableId].map((stableId) => nodeByStableId.get(stableId));
		const edgeText = `${fromStableId} ${edgeType} ${toStableId}`;
		Object.keys(propertyByName)
			.filter((propertyName) => !derivedEdgeNameList.includes(propertyName))
			.forEach((propertyName) => sayUnread(edgeText, propertyName, JSON.stringify(propertyByName[propertyName])));

		const isAtWrongOwner = rootedRoleList.includes(to.role) && from.role !== rootRole;
		if (edgeType === 'REFERENCES') {
			referenceList.push({ from, to, locator: propertyByName.locator, edgeText });
		} else if (edgeType === ownerEdgeTypeByRole[to.role] && !isAtWrongOwner && !ownerByNode.has(to)) {
			ownerByNode.set(to, from);
		} else {
			sayUnread(edgeText);
		}
	});

	const ownedNodesOf = (role) => nodeList.filter((node) => node.role === role && ownerByNode.has(node));

	const sayWhatIsUnread = () =>
		nodeList
			.filter(({ role }) => role !== rootRole)
			.forEach((node) => {
				if (!ownerByNode.has(node)) {
					sayUnread(node.stableId);
					return;
				}
				Object.entries(node.propertyByName)
					.filter(([propertyName]) => !readNamesByNode.get(node).has(propertyName))
					.forEach(([propertyName, value]) => sayUnread(node.stableId, propertyName, JSON.stringify(value)));
			});

	return {
		...{ read, referenceList, ownedNodesOf, sayUnread, sayWhatIsUnread },
		ownerOf: (node) => ownerByNode.get(node),
		isRoot: ({ role }) => role === rootRole,
	};
};

module.exports = { openGraph };
