'use strict';

const { compareText } = require('../../../lib/blockText/lib/lineOrder');
const { placeOfRecord } = require('../placeOfRecord');

const rule = ({ structure: { decisionRecordList }, specification: { recordSortKeyList } }) => {
	// A field that is null sorts as an empty text.
	const readField = (record, fieldName) => record[fieldName] ?? '';

	const compareRecords = (first, second) => {
		const decidingName = recordSortKeyList.find((fieldName) => readField(first, fieldName) !== readField(second, fieldName));
		return decidingName ? compareText(readField(first, decidingName), readField(second, decidingName)) : 0;
	};

	return decisionRecordList.flatMap((record, index) =>
		index > 0 && compareRecords(decisionRecordList[index - 1], record) > 0 ? [{ where: placeOfRecord(record, index) }] : [],
	);
};

module.exports = rule;
