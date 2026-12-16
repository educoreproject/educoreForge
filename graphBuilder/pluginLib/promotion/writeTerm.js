'use strict';

// One term of readTurtle as N-Triples writes it: <iri>, "text"@en, "2020-01-20"^^<…#date>, _:b1

const escapeByCharacter = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r' };

const writeLiteral = ({ lexicalForm, datatypeIri, languageTag }) => {
	const quotedText = `"${String(lexicalForm).replace(/[\\"\n\r]/g, (character) => escapeByCharacter[character])}"`;
	return languageTag ? `${quotedText}@${languageTag}` : `${quotedText}^^<${datatypeIri}>`;
};

const writeByTermKind = {
	iri: ({ iri }) => `<${iri}>`,
	literal: writeLiteral,
	blankNode: ({ blankNodeLabel }) => `_:${blankNodeLabel}`,
};

const writeTerm = (term) => writeByTermKind[term.termKind](term);

module.exports = writeTerm;
