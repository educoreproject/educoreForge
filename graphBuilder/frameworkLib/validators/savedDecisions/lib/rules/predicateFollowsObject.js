'use strict';

const { listWrongRecords } = require('../placeOfRecord');

const rule = ({ structure: { decisionRecordList } }) =>
	listWrongRecords({
		decisionRecordList,
		isWrong: ({ predicate, objectStableId }) => (predicate === null) !== (objectStableId === null),
		describe: ({ predicate, objectStableId }) => `They are ${predicate} and ${objectStableId}.`,
	});

module.exports = rule;
