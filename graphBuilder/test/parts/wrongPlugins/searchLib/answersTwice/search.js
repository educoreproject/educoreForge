'use strict';

module.exports = () => ({
	describeSearch: (request, callback) => {
		callback('', { mappingMethod: 'first' });
		callback('', { mappingMethod: 'second' });
	},
	findCandidates: (request, callback) => {
		setTimeout(() => callback('', { candidateListByStableId: {} }), 1);
		setTimeout(() => callback('', { candidateListByStableId: { second: [] } }), 2);
	},
});
