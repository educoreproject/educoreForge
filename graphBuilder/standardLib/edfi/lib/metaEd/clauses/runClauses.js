'use strict';

// Reads the clauses of a list, one after another, and gives all their fields in one object.
//
// A clause is a function: it takes its own tokens from the tokenReader and gives the fields it found.
// What the source doesn't say is absent, never undefined.

const runClauses = ({ clauseList, clauseByName, tokenReader }) => {
	const foundFieldList = clauseList.flatMap((clauseName) => Object.entries(clauseByName[clauseName](tokenReader)));
	return Object.fromEntries(foundFieldList.filter(([, found]) => found !== undefined));
};

module.exports = { runClauses };
