'use strict';

const placeOfRecord = ({ subjectStableId }, index) => `decisionRecordList[${index}] (${subjectStableId})`;

// The records for which a question is answered with yes, as problems.
const listWrongRecords = ({ decisionRecordList, isWrong, describe = () => '' }) =>
	decisionRecordList.flatMap((record, index) =>
		isWrong(record) ? [{ detail: describe(record), where: placeOfRecord(record, index) }] : [],
	);

module.exports = { placeOfRecord, listWrongRecords };
