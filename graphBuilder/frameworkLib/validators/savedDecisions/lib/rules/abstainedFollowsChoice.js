'use strict';

const { listWrongRecords } = require('../placeOfRecord');

const rule = ({ structure: { decisionRecordList } }) =>
	listWrongRecords({
		decisionRecordList,
		isWrong: ({ judge, abstained, objectStableId }) =>
			judge !== undefined && abstained !== (objectStableId === null && judge.choice === 'NONE'),
		describe: ({ judge, abstained, objectStableId }) =>
			`Here it is ${abstained}, with choice ${judge.choice} and objectStableId ${objectStableId}.`,
	});

module.exports = rule;
