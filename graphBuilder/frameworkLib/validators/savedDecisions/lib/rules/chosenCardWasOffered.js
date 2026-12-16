'use strict';

const { listWrongRecords } = require('../placeOfRecord');

const rule = ({ structure: { decisionRecordList }, settings: { onClassificationList } }) =>
	listWrongRecords({
		decisionRecordList,
		isWrong: ({ classification, objectStableId, filteredPoolStableIdList }) =>
			onClassificationList.includes(classification) &&
			objectStableId !== null &&
			!filteredPoolStableIdList.includes(objectStableId),
		describe: ({ objectStableId }) => `It is ${objectStableId}.`,
	});

module.exports = rule;
