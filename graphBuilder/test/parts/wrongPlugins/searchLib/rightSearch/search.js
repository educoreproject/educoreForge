'use strict';

// A made-up search that does all it promises.

module.exports = () => ({
	describeSearch: (request, callback) => callback('', { mappingMethod: 'made-up' }),
	findCandidates: ({ elementStableIdList }, callback) =>
		setTimeout(() => {
			const entryList = elementStableIdList.map((stableId) => [stableId, ['card1']]);
			callback('', { candidateListByStableId: Object.fromEntries(entryList) });
		}, 1),
});
