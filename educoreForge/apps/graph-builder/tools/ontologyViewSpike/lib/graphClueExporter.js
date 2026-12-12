'use strict';

// graphClueExporter.js — one clue (a UsagePattern node) becomes its view lines for one shape's slice (ontology forge Phase 1b):
// its rdf:type edc:GraphClue at its view-only address (ruling 2026-12-12: no address kind, so urn:educore:view:graphClue/...),
// and its question, query and caveat as plain literals where the slice uses them. A stored value that is not a string is
// written as nothing (the shape then reports the absence); a clue with no stableId is refused by name. PURE and synchronous.
//
//   makeGraphClueExporter({ termCurieSet }) → { error } | { graphClueLinesOf({ stableId, question, query, caveat }) → { lineList, refusalList } }

const path = require('path');
const viewIri = require(path.join(__dirname, 'viewIri'));
const ntriples = require(path.join(__dirname, 'ntriples'));

const RDF_TYPE_IRI = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const EDC = 'https://w3id.org/EDUcore/';
const LITERAL_FIELD_BY_TERM = { 'edc:question': 'question', 'edc:query': 'query', 'edc:caveat': 'caveat' };

const makeGraphClueExporter = ({ termCurieSet } = {}) => {
	if (!(termCurieSet instanceof Set)) {
		return { error: 'graphClueExporter REFUSED: termCurieSet is required' };
	}
	const graphClueLinesOf = (oneClue) => {
		const clue = viewIri.graphClueViewIriFor({ stableId: oneClue.stableId });
		if (clue.error) {
			return { lineList: [], refusalList: [clue.error] };
		}
		const lineList = [];
		const refusalList = [];
		const add = (predicateIri, objectTermText) => {
			const made = ntriples.tripleLineOf(clue.iri, predicateIri, objectTermText);
			return made.error ? refusalList.push(made.error) : lineList.push(made.lineText);
		};
		if (termCurieSet.has('edc:GraphClue')) {
			add(RDF_TYPE_IRI, `<${EDC}GraphClue>`);
		}
		Object.entries(LITERAL_FIELD_BY_TERM).filter(([termCurie, fieldName]) => termCurieSet.has(termCurie) && typeof oneClue[fieldName] === 'string').forEach(([termCurie, fieldName]) => {
			add(`${EDC}${termCurie.replace('edc:', '')}`, ntriples.plainLiteralTermOf(oneClue[fieldName]).termText);
		});
		return refusalList.length > 0 ? { lineList: [], refusalList } : { lineList, refusalList };
	};
	return { graphClueLinesOf };
};

module.exports = { makeGraphClueExporter };
