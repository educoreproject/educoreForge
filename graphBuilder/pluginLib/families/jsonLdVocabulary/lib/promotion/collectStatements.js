'use strict';

// A Map of statements, and the faults of making it. The key holds the value too, so each statement is only its key:
//
//     term|<ID>|<statement name>|<text or ID referred to>      foreign|<IRI>|<its statements as JSON>
//     term|<ID>|description|<text>                             unread|<what the graph has and no rule reads>
const collectStatements = ({ addStatement }) => {
	const statementByKey = new Map();
	const faultList = [];

	const addKey = (...partList) => {
		const fault = addStatement({ statementByKey, statementKey: partList.join('|'), statement: {} });
		if (fault) {
			faultList.push(fault);
		}
	};

	return {
		statementByKey,
		faultList,
		addTerm: ({ termId, statementName, statedValue }) => addKey('term', termId, statementName, statedValue),
		addForeign: ({ iri, statements }) => addKey('foreign', iri, JSON.stringify(statements)),
		addUnread: (...partList) => addKey('unread', ...partList),
	};
};

module.exports = collectStatements;
