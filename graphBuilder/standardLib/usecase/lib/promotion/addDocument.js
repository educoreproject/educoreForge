'use strict';

const { listValues } = require('./listValues');

// Adds a statement for each value of a use case document, and gives the faults of adding them:
//
//     case|uc:packing|/actors/0/role|"sends"
const addDocument = ({ document, statementByKey, addStatement }) =>
	listValues({ value: document }).map(({ pointer, value }) =>
		addStatement({
			statementByKey,
			statementKey: `case|${document.id}|${pointer}|${JSON.stringify(value)}`,
			statement: {},
		}),
	);

module.exports = { addDocument };
