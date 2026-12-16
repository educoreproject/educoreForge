'use strict';

const { listWrongRecords } = require('../placeOfRecord');

const rule = ({ structure: { decisionRecordList }, specification: { confidenceByCategory } }) => {
	const rightConfidence = ({ judge }) => confidenceByCategory[judge.category] ?? null;
	return listWrongRecords({
		decisionRecordList,
		isWrong: (record) => record.judge !== undefined && record.confidence !== rightConfidence(record),
		describe: (record) => `${record.judge.category} gives ${rightConfidence(record)}, and here it is ${record.confidence}.`,
	});
};

module.exports = rule;
