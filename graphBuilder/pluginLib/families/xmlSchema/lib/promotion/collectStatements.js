'use strict';

// A Map of statements, and the faults of making it. Both sides make their keys here. The key holds the
// value too, so most statements are only their key:
//
//     file|<file>                                  a schema file
//     tag|<file>|<locator>|<tag>                   every tag
//     attribute|<file>|<locator>|<name>|<value>
//     text|<file>|<locator>|<text as JSON>         of a documentation tag
//     strayText|<file>|<locator>|<text as JSON>    of any other tag: the graph has none
//     comment|<file>|<locator>|<number>|<before which child, or prolog, or epilog>|<text as JSON>
//     unread|<what the graph has and no rule reads>

const makeCollector = ({ addStatement }) => () => {
	const statementByKey = new Map();
	const faultList = [];

	const addKey = (partList, statement = {}) => {
		const fault = addStatement({ statementByKey, statementKey: partList.join('|'), statement });
		if (fault) {
			faultList.push(fault);
		}
	};

	const addTag = ({ filePath, locator, localTag, attributeList, documentationText, strayText }, statement) => {
		addKey(['tag', filePath, locator, localTag], statement);
		attributeList.forEach(({ attributeName, attributeValue }) =>
			addKey(['attribute', filePath, locator, attributeName, attributeValue], statement),
		);
		if (documentationText !== undefined) {
			addKey(['text', filePath, locator, JSON.stringify(documentationText)], statement);
		}
		if (strayText) {
			addKey(['strayText', filePath, locator, JSON.stringify(strayText)], statement);
		}
	};

	return {
		statementByKey,
		faultList,
		addFile: ({ filePath }, statement) => addKey(['file', filePath], statement),
		addTag,
		addComment: ({ filePath, locator, commentIndex, commentPlace, commentText }) =>
			addKey(['comment', filePath, locator, commentIndex, commentPlace, JSON.stringify(commentText)]),
		addUnread: (...partList) => addKey(['unread', ...partList]),
	};
};

module.exports = makeCollector;
