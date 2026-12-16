'use strict';

// The graph, read from the use cases outwards. It remembers what was read, so that at the end it
// can say what nothing has read. The documents state no such thing, so it counts as invented.
//
//     openNode(stableId)                        a reader: { stableId, role, read(propertyName) }
//     follow({ fromStableId, edgeTypeList })    [{ edge, target }], both readers, in list order
//     listUnread()                              a text for each node, edge and property never read

const makeReader = (propertyByName) => {
	const readNames = new Set();
	return {
		readNames,
		propertyByName,
		read: (propertyName) => {
			readNames.add(propertyName);
			return propertyByName[propertyName];
		},
	};
};

const openGraph = ({ nodeList, edgeList, findDerivedNames }) => {
	const nodeReaderByStableId = new Map(
		nodeList.map(({ stableId, role, propertyByName }) => [stableId, { stableId, role, ...makeReader(propertyByName) }]),
	);
	const edgeReaderList = edgeList.map(({ fromStableId, edgeType, toStableId, propertyByName = {} }) => ({
		...{ fromStableId, edgeType, toStableId },
		...makeReader(propertyByName),
	}));
	const edgeReaderListByFrom = Map.groupBy(edgeReaderList, ({ fromStableId }) => fromStableId);
	const reached = new Set();

	const openNode = (stableId) => {
		const node = nodeReaderByStableId.get(stableId);
		reached.add(node);
		return node;
	};

	const follow = ({ fromStableId, edgeTypeList }) =>
		(edgeReaderListByFrom.get(fromStableId) || [])
			.filter(({ edgeType }) => edgeTypeList.includes(edgeType))
			.map((edge) => ({ edge, listPosition: edge.read('listPosition') }))
			.sort((left, right) => left.listPosition - right.listPosition)
			.map(({ edge }) => {
				reached.add(edge);
				return { edge, target: openNode(edge.toStableId) };
			});

	const listUnread = () => {
		const listOf = ({ readerList, nameReader }) =>
			readerList.flatMap((reader) => {
				const name = nameReader(reader);
				if (!reached.has(reader)) {
					return [name];
				}
				const derivedNameList = findDerivedNames(reader);
				return Object.keys(reader.propertyByName)
					.filter((propertyName) => !reader.readNames.has(propertyName) && !derivedNameList.includes(propertyName))
					.map((propertyName) => `${name}|${propertyName}|${JSON.stringify(reader.propertyByName[propertyName])}`);
			});
		return [
			...listOf({ readerList: [...nodeReaderByStableId.values()], nameReader: ({ stableId }) => `node|${stableId}` }),
			...listOf({
				readerList: edgeReaderList,
				nameReader: ({ fromStableId, edgeType, toStableId }) => `edge|${fromStableId} ${edgeType} ${toStableId}`,
			}),
		];
	};

	return { openNode, follow, listUnread };
};

module.exports = { openGraph };
