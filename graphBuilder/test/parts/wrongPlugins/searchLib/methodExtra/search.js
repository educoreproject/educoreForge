'use strict';

const answer = (request, callback) => callback('', { mappingMethod: 'made-up' });

module.exports = () => ({ describeSearch: answer, findCandidates: answer, findMore: answer });
