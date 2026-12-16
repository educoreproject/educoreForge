'use strict';

// Writes a record of decisions as its text. The bridge saves this text, and the validator writes it
// again to compare.

const { headerFieldList } = require('../savedDecisions.specification.json');

const joinMembers = ({ object, nameList }) =>
	`{${nameList.map((name) => `${JSON.stringify(name)}:${writeSorted(object[name])}`).join(',')}}`;

// JSON.stringify can't do this: JavaScript puts names that are whole numbers first, by size, and a
// judge's table of choices has such names.
const writeSorted = (value) => {
	if (Array.isArray(value)) {
		return `[${value.map(writeSorted).join(',')}]`;
	}
	return value !== null && typeof value === 'object'
		? joinMembers({ object: value, nameList: Object.keys(value).sort() })
		: JSON.stringify(value);
};

const writeDecisionText = ({ header, decisionRecordList, refusalList }) => {
	const headerText = joinMembers({
		object: header,
		nameList: headerFieldList.map(({ fieldName }) => fieldName).filter((name) => header[name] !== undefined),
	});
	return `{"header":${headerText},"decisionRecordList":${writeSorted(decisionRecordList)},"refusalList":${writeSorted(refusalList)}}`;
};

module.exports = { writeDecisionText };
