'use strict';

// What came of the elements that were looked at.

const countRecords = ({ decisionRecordList }) => {
	const countOf = (isOne) => decisionRecordList.filter(isOne).length;
	return {
		subjectCount: decisionRecordList.length,
		pickedCount: countOf(({ objectStableId }) => objectStableId !== null),
		noneCount: countOf(({ abstained }) => abstained === true),
		unresolvedCount: countOf(({ classification }) => classification === 'orphan'),
	};
};

module.exports = { countRecords };
