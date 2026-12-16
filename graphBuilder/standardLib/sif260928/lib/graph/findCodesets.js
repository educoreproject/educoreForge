'use strict';

// Finds the lists of allowed values: findCodesets({ fieldList }) gives one for each, with its fields.
//
// SIF writes such a list in the Format cell of every field that uses it. The same text is the same
// list, so its ID is made of the text. SIF gives it no name. It is named after the fields that use
// it, each with its element, because many are just called Code.

const crypto = require('crypto');
const { groupInOrder } = require('./groupInOrder');

const namedFieldCount = 3;

const makeName = (fieldList) => {
	const fieldNameList = [...new Set(fieldList.map(({ xpath }) => xpath.split('/').slice(-2).join('/')))];
	const shownText = fieldNameList.slice(0, namedFieldCount).join(', ');
	const restCount = fieldNameList.length - namedFieldCount;
	return restCount > 0 ? `${shownText} and ${restCount} more` : shownText;
};

const findCodesets = ({ fieldList }) =>
	groupInOrder({
		itemList: fieldList.filter(({ codeValueList }) => codeValueList),
		textOf: ({ format }) => format,
	}).map((userList) => {
		const [{ format, codeValueList }] = userList;
		return {
			digest: crypto.createHash('sha256').update(format).digest('hex'),
			name: makeName(userList),
			formatCellText: format,
			codeValueList,
			fieldList: userList,
		};
	});

module.exports = { findCodesets };
