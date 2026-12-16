'use strict';

// Two of the stored texts are near the most that the driver can bind as one value, and near the
// longest string that JavaScript can hold. So a text goes in and out as bytes, and the column holds
// text, as the other programs that read the database expect.

const largestByteCount = 536870888;

const boundAsText = 'CAST(? AS TEXT)';

const readAsBytes = (columnName) => `CAST(${columnName} AS BLOB)`;

const refuseTooBig = ({ textName, textBuffer }) =>
	textBuffer.length > largestByteCount
		? `${textName} has ${textBuffer.length} bytes, and the most that can be saved is ${largestByteCount}`
		: '';

module.exports = { largestByteCount, boundAsText, readAsBytes, refuseTooBig };
