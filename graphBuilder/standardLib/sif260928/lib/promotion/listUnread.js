'use strict';

// What the graph has and neither the rebuilding reads nor derivedNames.json knows, as statements.
// The file says no such thing, so each counts as invented.

const { everywhere, propertyNameListByLabel, edgePropertyNameListByEdgeType } = require('./derivedNames.json');

const sayUnread = (...partList) => ({ statementKey: ['unread', ...partList].join('|'), statement: {} });

const listUnreadProperties = ({ place, propertyByName, knownNames }) =>
	Object.entries(propertyByName)
		.filter(([propertyName]) => !knownNames.has(propertyName))
		.map(([propertyName, found]) => sayUnread(place, propertyName, JSON.stringify(found)));

const listUnreadNodeProperties = ({ nodeList, readNameListByLabel, findLabel, stableUriPropertyName }) =>
	nodeList.flatMap(({ stableId, labels, propertyByName }) => {
		const label = findLabel(labels);
		return label
			? listUnreadProperties({
					place: stableId,
					propertyByName,
					knownNames: new Set([
						...everywhere,
						...propertyNameListByLabel[label],
						...(readNameListByLabel[label] || []),
						stableUriPropertyName,
					]),
				})
			: [sayUnread(stableId)];
	});

const listUnreadEdgeProperties = ({ edgeList }) =>
	edgeList.flatMap(({ edgeType, fromStableId, toStableId, propertyByName = {} }) => {
		const place = `${fromStableId} ${edgeType} ${toStableId}`;
		const knownNameList = edgePropertyNameListByEdgeType[edgeType];
		return knownNameList
			? listUnreadProperties({ place, propertyByName, knownNames: new Set(['provenanceTier', ...knownNameList]) })
			: [sayUnread(place)];
	});

module.exports = { listUnreadNodeProperties, listUnreadEdgeProperties, sayUnread };
