'use strict';

module.exports = () => ({
	describeSearch: ({ searchSettings }, callback) => callback('', { mappingMethod: searchSettings.name.text }),
	findCandidates: (request, callback) => callback('nothing can be found today'),
});
