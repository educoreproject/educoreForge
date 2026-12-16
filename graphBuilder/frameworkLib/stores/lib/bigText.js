'use strict';

// Two of the stored texts are near the most that SQLite can hold, and near the longest string that
// JavaScript can hold. So a text goes in and out as bytes, and the column holds
// text, as the other programs that read the database expect.

// SQLite's limit of 536,870,888 bytes is for the whole row. This leaves room for the other columns.
const largestByteCount = 536800000;

const boundAsText = 'CAST(? AS TEXT)';

const readAsBytes = (columnName) => `CAST(${columnName} AS BLOB)`;

const refuseTooBig = ({ textName, textBuffer }) =>
	textBuffer.length > largestByteCount
		? `${textName} has ${textBuffer.length} bytes, and the most that can be saved is ${largestByteCount}`
		: '';

module.exports = { largestByteCount, boundAsText, readAsBytes, refuseTooBig };
