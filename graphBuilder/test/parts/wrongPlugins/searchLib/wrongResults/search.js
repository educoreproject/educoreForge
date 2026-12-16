'use strict';

module.exports = () => ({
	describeSearch: (request, callback) => callback('', { mappingMethod: 'made-up', speed: 'high' }),
	findCandidates: (request, callback) =>
		callback('', { candidateListByStableId: { element1: ['card1', 'card1', 'cardNowhere'] } }),
});
