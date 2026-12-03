'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// nTriplesLoader.js — H2 for the DCMI Metadata Terms forge (odite P1b; DESIGN-dctermsForge-113026 §2): a STRICT reader of the subset of
// N-Triples (W3C RDF 1.1 N-Triples) that DCMI's dublin_core_terms.nt uses, and nothing more. Measured on the snapshot (SURVEY-P1b Q2):
// 700 triples; every subject and predicate an IRI; every object an IRI, a "…"@<tag> literal or a "…"^^<datatype> literal; 0 blank
// nodes; 0 backslash escapes; no comment line.
//
// It REFUSES, by name and line number, everything outside that subset rather than guessing at it:
//   a blank node (_:…) in any position; a backslash (an escape: \", \n, \u…); a language tag or a datatype the caller does not admit;
//   a plain (untagged, untyped) literal; a comment line; a line of any other shape; the same triple stated twice.
// A later standard published as N-Triples could reuse this file; it moves to lib/ only when a second user appears (DESIGN §3).
//
// PURE where it can be: readStrictSubset({ sourceText, admittedLanguageTagList, admittedDatatypeIriList }) returns
// { statementListBySubjectIri, subjectIriList, tripleCount } or { problemText }, and never throws. loadSource is the framework's loader
// shape: callback(errString, loaded).

const fs = require('fs');
const path = require('path');

// an IRI reference as N-Triples writes it: no space, no <>"{}|^` and no backslash (the backslash is refused separately, by name)
const IRI_SOURCE = '<([^<>"{}|^`\\\\\\u0000-\\u0020]+)>';
const LITERAL_SOURCE = '"([^"\\\\\\n\\r]*)"(?:@([A-Za-z]+(?:-[A-Za-z0-9]+)*)|\\^\\^' + IRI_SOURCE + ')?';
const TRIPLE_LINE_REGEX = new RegExp(`^${IRI_SOURCE} ${IRI_SOURCE} (?:${IRI_SOURCE}|${LITERAL_SOURCE}) \\.$`);
const BLANK_NODE_REGEX = /(^|\s)_:/;
const TERM_KIND = Object.freeze({ IRI: 'iri', LITERAL: 'literal' });

// problemOfLine — the named reason a non-empty line is outside the subset, or undefined when it is a triple of the subset
const problemOfLine = ({ lineText, lineNumber, admittedLanguageTagList, admittedDatatypeIriList }) => {
	if (lineText.startsWith('#')) {
		return `line ${lineNumber} is a comment; the strict N-Triples subset of this source has none`;
	}
	if (BLANK_NODE_REGEX.test(lineText)) {
		return `line ${lineNumber} holds a blank node (${lineText.slice(0, 120)}); the strict N-Triples subset admits none, because a blank node has no identity a graph node could keep`;
	}
	if (lineText.indexOf('\\') !== -1) {
		return `line ${lineNumber} holds a backslash escape (${lineText.slice(0, 120)}); the strict N-Triples subset admits no escape`;
	}
	const tripleMatch = lineText.match(TRIPLE_LINE_REGEX);
	if (tripleMatch === null) {
		return `line ${lineNumber} is not one triple of the strict subset (<iri> <iri> <iri>|"literal"@tag|"literal"^^<iri> .): ${lineText.slice(0, 120)}`;
	}
	const [, , , objectIri, lexicalForm, languageTag, datatypeIri] = tripleMatch;
	if (objectIri === undefined && languageTag === undefined && datatypeIri === undefined) {
		return `line ${lineNumber} holds a plain literal "${lexicalForm.slice(0, 60)}" with neither a language tag nor a datatype; the source states every literal with one`;
	}
	if (languageTag !== undefined && admittedLanguageTagList.indexOf(languageTag) === -1) {
		return `line ${lineNumber} holds a literal with language tag @${languageTag}, which is not an admitted language (admitted: ${admittedLanguageTagList.map((oneTag) => `@${oneTag}`).join(', ')})`;
	}
	if (datatypeIri !== undefined && admittedDatatypeIriList.indexOf(datatypeIri) === -1) {
		return `line ${lineNumber} holds a literal of datatype <${datatypeIri}>, which is not an admitted datatype (admitted: ${admittedDatatypeIriList.join(', ')})`;
	}
	return undefined;
};

// objectTermOf — the object of a matched triple line: { termKind: 'iri', iri } or { termKind: 'literal', lexicalForm, languageTag?, datatypeIri? }
const objectTermOf = (tripleMatch) => {
	const [, , , objectIri, lexicalForm, languageTag, datatypeIri] = tripleMatch;
	if (objectIri !== undefined) {
		return { termKind: TERM_KIND.IRI, iri: objectIri };
	}
	return { termKind: TERM_KIND.LITERAL, lexicalForm, ...(languageTag === undefined ? {} : { languageTag }), ...(datatypeIri === undefined ? {} : { datatypeIri }) };
};

const readStrictSubset = ({ sourceText, admittedLanguageTagList, admittedDatatypeIriList }) => {
	if (!Array.isArray(admittedLanguageTagList) || !Array.isArray(admittedDatatypeIriList)) {
		return { problemText: `${moduleName}: admittedLanguageTagList and admittedDatatypeIriList are both required lists (the caller's profile names them)` };
	}
	const lineTextList = sourceText.split('\n');
	const statementListBySubjectIri = {};
	const subjectIriList = [];
	const seenTripleTextSet = new Set();
	let tripleCount = 0;
	for (let lineIndex = 0; lineIndex < lineTextList.length; lineIndex++) {
		const lineText = lineTextList[lineIndex];
		const lineNumber = lineIndex + 1;
		if (lineText === '') {
			continue;
		}
		const lineProblem = problemOfLine({ lineText, lineNumber, admittedLanguageTagList, admittedDatatypeIriList });
		if (lineProblem !== undefined) {
			return { problemText: lineProblem };
		}
		if (seenTripleTextSet.has(lineText)) {
			return { problemText: `line ${lineNumber} states a triple the source already stated (${lineText.slice(0, 120)}); a statement is stated once` };
		}
		seenTripleTextSet.add(lineText);
		const tripleMatch = lineText.match(TRIPLE_LINE_REGEX);
		const subjectIri = tripleMatch[1];
		if (statementListBySubjectIri[subjectIri] === undefined) {
			statementListBySubjectIri[subjectIri] = [];
			subjectIriList.push(subjectIri);
		}
		statementListBySubjectIri[subjectIri].push({ predicateIri: tripleMatch[2], objectTerm: objectTermOf(tripleMatch), lineNumber });
		tripleCount += 1;
	}
	return { statementListBySubjectIri, subjectIriList, tripleCount };
};

// loadSourceWith — the framework loader for one profile: callback(errString, { sourceFileName, snapshotKey, tripleCount, ... })
const loadSourceWith = ({ admittedLanguageTagList, admittedDatatypeIriList }) => ({ sourcePath, additionalSourceInputPathByName, xLog }, callback) => {
	if (typeof sourcePath !== 'string' || !fs.existsSync(sourcePath)) {
		callback(`${moduleName} REFUSED: the source path ${JSON.stringify(sourcePath)} does not exist`);
		return;
	}
	const read = readStrictSubset({ sourceText: fs.readFileSync(sourcePath, 'utf8'), admittedLanguageTagList, admittedDatatypeIriList });
	if (read.problemText !== undefined) {
		callback(`${moduleName} REFUSED: ${path.basename(sourcePath)} ${read.problemText}`);
		return;
	}
	callback('', { ...read, sourceFileName: path.basename(sourcePath), snapshotKey: path.basename(path.dirname(sourcePath)) });
};

module.exports = { readStrictSubset, loadSourceWith, TERM_KIND, moduleName };
