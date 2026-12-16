'use strict';

// A search text is a node of its own, with an edge to each node whose text it is. The edge names the
// properties that hold the text there. Space around the text doesn't count: the forge takes it off.

const rule = ({ settings, report }) => {
	const { searchTextLabel, searchTextEdgeType, propertyNamesHeldBy, textPropertyName, cardLabelList } = settings;
	const searchTextById = new Map();
	const propertiesById = new Map();

	const checkNode = ({ line, where }) => {
		const { stableId, labels, properties } = line;
		if (labels.includes(searchTextLabel)) {
			searchTextById.set(stableId, { text: properties[textPropertyName]?.[0], where, edgeCount: 0 });
			return;
		}
		// Cards are the larger part of a hub's block and have no search texts, so they aren't held.
		if (!labels.some((label) => cardLabelList.includes(label))) {
			propertiesById.set(stableId, properties);
		}
	};

	const checkEdge = ({ line, where }) => {
		if (line.type !== searchTextEdgeType) {
			return;
		}
		const searchText = searchTextById.get(line.fromRef.id);
		if (!searchText) {
			report({ detail: `${line.fromRef.id} is not a search text.`, where });
			return;
		}
		searchText.edgeCount += 1;

		const propertyNameList = line.properties[propertyNamesHeldBy] || [];
		if (propertyNameList.length === 0) {
			report({ detail: `The edge has no ${propertyNamesHeldBy}.`, where });
		}
		const properties = propertiesById.get(line.toRef.id) || {};
		const holdsTheText = (propertyName) => properties[propertyName]?.some((text) => `${text}`.trim() === searchText.text);
		propertyNameList
			.filter((propertyName) => !holdsTheText(propertyName))
			.forEach((propertyName) =>
				report({ detail: `${propertyName} of ${line.toRef.id} is not the text of ${line.fromRef.id}.`, where }),
			);
	};

	const checkByKind = { node: checkNode, edge: checkEdge };
	const checkLine = ({ line, where }) => checkByKind[line.kind]?.({ line, where });

	const finishBlock = () =>
		searchTextById.forEach(({ where, edgeCount }) => {
			if (edgeCount === 0) {
				report({ detail: 'It is the text of no node.', where });
			}
		});

	return { checkLine, finishBlock };
};

module.exports = rule;
