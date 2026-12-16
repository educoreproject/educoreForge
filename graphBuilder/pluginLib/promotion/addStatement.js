'use strict';

// Adds one statement to a promotion plugin's Map. A key that is there already is an error text: two places in the graph, or in
// the source, would otherwise be compared as one.
const addStatement = ({ statementByKey, statementKey, statement }) => {
	if (statementByKey.has(statementKey)) {
		return `the statement ${statementKey} is there twice`;
	}
	statementByKey.set(statementKey, statement);
	return '';
};

module.exports = addStatement;
