'use strict';

// The lists of one file, ( a b c ) in Turtle, as arrays of IRIs by the label of their first cell.
// Turtle writes a list as a chain of blank nodes, each with an item and the next cell. The file's
// blank nodes are all cells of such chains; any other one is a fault.

const rdfIris = require('./rdfIris.json');

const readCell = (cellStatementList) => {
	const objectOf = (wantedIri) => cellStatementList.find(({ predicateIri }) => predicateIri === wantedIri)?.objectTerm;
	const [item, next] = [objectOf(rdfIris.first), objectOf(rdfIris.rest)];
	const isCell = cellStatementList.length === 2 && item?.termKind === 'iri' && (next?.blankNodeLabel || next?.iri === rdfIris.nil);
	return isCell ? { itemIri: item.iri, nextLabel: next.blankNodeLabel } : undefined;
};

const readLists = ({ sourceFileName, statementList }) => {
	const cellStatementList = statementList.filter(({ subjectTerm }) => subjectTerm.termKind === 'blankNode');
	const cellByLabel = Object.fromEntries(
		Object.entries(Object.groupBy(cellStatementList, ({ subjectTerm }) => subjectTerm.blankNodeLabel)).map(
			([label, itsStatementList]) => [label, readCell(itsStatementList)],
		),
	);
	const badLabelList = Object.keys(cellByLabel).filter((label) => !cellByLabel[label]);
	if (badLabelList.length > 0) {
		return {
			itemIriListByLabel: {},
			faultList: badLabelList.map((label) => `${sourceFileName}: the blank node ${label} isn't part of a list of IRIs`),
		};
	}

	const followingLabelList = Object.values(cellByLabel).map(({ nextLabel }) => nextLabel);
	const firstLabelList = Object.keys(cellByLabel).filter((label) => !followingLabelList.includes(label));
	const followChain = (firstLabel) => {
		const itemIriList = [];
		for (let label = firstLabel; label; label = cellByLabel[label].nextLabel) {
			itemIriList.push(cellByLabel[label].itemIri);
		}
		return itemIriList;
	};
	return { itemIriListByLabel: Object.fromEntries(firstLabelList.map((label) => [label, followChain(label)])), faultList: [] };
};

module.exports = readLists;
