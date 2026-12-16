'use strict';

// The statements of a vocabulary. The key holds the value too, so each statement is only its key:
//
//     term|<ID>|<statement name>|<text or ID referred to>      foreign|<IRI>|<its statements as JSON>
//     term|<ID>|description|<text>                             unread|<what the graph has and no rule reads>
const collectTermStatements = ({ collectStatements }) => {
	const statements = collectStatements();
	const { addKey } = statements;

	return {
		...statements,
		addTerm: ({ termId, statementName, statedValue }) => addKey(['term', termId, statementName, statedValue]),
		addForeign: ({ iri, statements: statedByName }) => addKey(['foreign', iri, JSON.stringify(statedByName)]),
	};
};

module.exports = collectTermStatements;
