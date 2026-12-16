'use strict';

// A Map of statements, and the faults of making it. The key holds the value too, so most statements are only their key:
//
//     schema|<component>||declared                                outOfScope|<file>|<JSON pointer>
//     schema|<component>|<JSON pointer>|declared                  file|<file>|schema|<component>
//     schema|<component>|<JSON pointer>|<the value as JSON>       unread|<what the graph has and no rule reads>
const collectStatements = ({ addStatement }) => {
	const statementByKey = new Map();
	const faultList = [];

	const addKey = (partList, statement = {}) => {
		const fault = addStatement({ statementByKey, statementKey: partList.join('|'), statement });
		if (fault) {
			faultList.push(fault);
		}
	};

	return {
		statementByKey,
		faultList,
		addKey,
		addDeclared: ({ schemaName, pointer }, statement) => addKey(['schema', schemaName, pointer, 'declared'], statement),
		addValue: ({ schemaName, pointer, value }, statement) =>
			addKey(['schema', schemaName, pointer, JSON.stringify(value)], statement),
		addFile: ({ sourceFileName, schemaName }) => addKey(['file', sourceFileName, 'schema', schemaName]),
		addUnread: (...partList) => addKey(['unread', ...partList]),
	};
};

module.exports = collectStatements;
