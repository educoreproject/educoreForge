'use strict';

// ntriples.js — N-Triples lines for the view (W3C RDF 1.1 N-Triples), carried over unchanged from the Phase 1 spike
// (apps/graph-builder/tools/ontologyViewSpike/lib/ntriples.js). PURE: returns { lineText } or { error }, never throws.
//
//   iriTermOf(iri)            → { termText } | { error }   an IRI holding a character N-Triples forbids in IRIREF is REFUSED,
//                                                          never silently re-encoded (every IRI here was minted or stored encoded)
//   plainLiteralTermOf(text)  → { termText }               a plain literal (xsd:string, no language tag): the view's literal rule
//   tripleLineOf(subjectIri, predicateIri, objectTermText) → { lineText } | { error }

const FORBIDDEN_IN_IRI_PATTERN = /[\u0000-\x20<>"{}|^`\\]/;

const iriTermOf = (iri) => {
	if (typeof iri !== 'string' || iri.length === 0 || FORBIDDEN_IN_IRI_PATTERN.test(iri) || !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(iri)) {
		return { error: `ntriples REFUSED: ${JSON.stringify(iri)} is not an absolute IRI N-Triples can write unescaped` };
	}
	return { termText: `<${iri}>` };
};

const plainLiteralTermOf = (text) => ({
	termText: `"${String(text).replace(/[\\"\n\r\u0000-\u001f]/g, (character) => {
		if (character === '\\') { return '\\\\'; }
		if (character === '"') { return '\\"'; }
		if (character === '\n') { return '\\n'; }
		if (character === '\r') { return '\\r'; }
		return `\\u${character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
	})}"`,
});

const tripleLineOf = (subjectIri, predicateIri, objectTermText) => {
	const subjectTerm = iriTermOf(subjectIri);
	if (subjectTerm.error) {
		return { error: subjectTerm.error };
	}
	const predicateTerm = iriTermOf(predicateIri);
	if (predicateTerm.error) {
		return { error: predicateTerm.error };
	}
	return { lineText: `${subjectTerm.termText} ${predicateTerm.termText} ${objectTermText} .` };
};

module.exports = { iriTermOf, plainLiteralTermOf, tripleLineOf };
