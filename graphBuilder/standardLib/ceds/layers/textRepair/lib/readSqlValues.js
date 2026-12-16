'use strict';

// The values of an SQL list, a, N'b''c', NULL, as [ 'a', "b'c", null ]

const sqlValueSource = `N?'(?:[^']|'')*'|[^\\s,][^,]*`;

const readSqlValue = (valueText) => {
	const [, quotedText] = valueText.match(/^N?'([\s\S]*)'$/) || [];
	if (quotedText !== undefined) {
		return quotedText.replaceAll("''", "'");
	}
	const bareText = valueText.trim();
	return bareText.toUpperCase() === 'NULL' ? null : bareText;
};

const readSqlValues = (listText) => (listText.match(new RegExp(sqlValueSource, 'g')) || []).map(readSqlValue);

module.exports = { sqlValueSource, readSqlValue, readSqlValues };
