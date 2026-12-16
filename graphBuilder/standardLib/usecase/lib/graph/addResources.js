'use strict';

// Adds the web pages and documents that a use case or a story points to.

const addResources = ({ resourceList = [], fromStableId, ownIdStart, place, draft }) =>
	resourceList.forEach(({ identifier, title, url }, listPosition) => {
		const stableId = identifier || `usecase:resource/${ownIdStart}.${listPosition}`;
		const resourcePlace = `${place}.${listPosition}`;
		draft.addNode({ stableId, role: 'DmeResource', name: title, carriedProperties: { url }, place: resourcePlace });
		draft.addEdge({
			edgeType: 'HAS_RESOURCE',
			fromStableId,
			toStableId: stableId,
			edgeProperties: { listPosition },
			place: resourcePlace,
		});
	});

module.exports = { addResources };
