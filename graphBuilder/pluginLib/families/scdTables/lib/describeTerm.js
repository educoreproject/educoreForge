'use strict';

// What a pair of rows says about its term: the node's name, description and carried properties, and
// the prefix of the namespace its IRI belongs to. A cell is carried as it is printed, an empty one too.

const { findNotes, listCitedNumbers } = require('./findNotes');

const describeTerm = ({ pair, definitionTable, termTable, noIriCellText }) => {
	const { definitionRow, termRow } = pair;
	const { alias: name, description, ...definitionCells } = definitionRow.cellByColumnName;
	const { alias, termIri, termNamespace, ...otherTermCells } = termRow ? termRow.cellByColumnName : {};

	// a term of no vocabulary has the same mark in both cells
	const unmarkedList = [termIri, termNamespace].filter((cellText) => cellText !== noIriCellText);
	const hasIri = Boolean(termRow) && unmarkedList.length === 2;
	const isHalfMarked = Boolean(termRow) && unmarkedList.length === 1;

	const { noteProperties, faultList } = findNotes({ table: definitionTable, noteNumberList: listCitedNumbers(description) });
	const mistakeIdList = [...new Set([...definitionRow.mistakeIdList, ...(termRow ? termRow.mistakeIdList : [])])];

	return {
		name,
		description,
		carriedProperties: {
			...definitionCells,
			...(hasIri && { termIri, termNamespace }),
			...otherTermCells,
			...noteProperties,
			sourceTables: [definitionTable, termTable].filter((table) => table).map(({ tableNumber }) => `Table ${tableNumber}`).join(', '),
			...(mistakeIdList.length > 0 && { sourceErratum: mistakeIdList.join(',') }),
		},
		namespacePrefix: hasIri ? termNamespace : undefined,
		faultList: [
			...faultList.map((fault) => `line ${definitionRow.lineNumber}: ${name}: ${fault}`),
			...(isHalfMarked ? [`line ${termRow.lineNumber}: ${name} has an IRI or a namespace, but not both`] : []),
		],
	};
};

module.exports = describeTerm;
