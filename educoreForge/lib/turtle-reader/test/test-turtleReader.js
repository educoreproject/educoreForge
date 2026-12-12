#!/usr/bin/env node
'use strict';

// test-turtleReader.js — the shared Turtle reader (educoreOntologyForge Phase 2), step by step. Each section is one proven step
// of the build; its twins are the planted faults it was OBSERVED to catch (moduleDouble compiles the reader in memory with one
// textual mutation, so no fault is ever written into the tree).
//
// Run: node lib/turtle-reader/test/test-turtleReader.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the shared Turtle reader: its subset read, every construct outside it refused by name
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 at least one failed.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const harness = require('../../../test/testLib/harness')(moduleName);
const moduleDouble = require(path.join(__dirname, '..', '..', 'forge-framework', 'test', 'testSupport', 'moduleDouble'));

const READER_PATH = path.join(__dirname, '..', 'turtle-reader.js');
const FIXTURE_DIR_PATH = path.join(__dirname, 'fixtures');
const ONTOLOGY_FIXTURE_DIR_PATH = path.join(FIXTURE_DIR_PATH, 'ontology');
const ONTOLOGY_FILE_NAME = 'educoreOntology.ttl';
const SHAPES_FILE_NAME = 'educoreOntologyShapes.ttl';

const reader = require(READER_PATH);
const ontologyTextFor = (fileName) => fs.readFileSync(path.join(ONTOLOGY_FIXTURE_DIR_PATH, fileName), 'utf8');

// twinIsRed — compile the reader with one mutation and ask a probe whether the fault shows
const runTwinList = (twinList, probe) =>
	twinList.forEach((oneTwin) => {
		const mutatedReader = moduleDouble.loadWithMutations({ modulePath: READER_PATH, mutationList: [{ modulePath: READER_PATH, find: oneTwin.find, replace: oneTwin.replace }] });
		const redReason = probe(mutatedReader);
		harness.ok(`twin '${oneTwin.twinName}' is RED${redReason ? ` (${redReason})` : ''}`, Boolean(redReason));
	});

// =====================================================================================================================
harness.section('fixtures — the ontology copies are the text the SHA256SUMS record names');
// =====================================================================================================================
const recordedShaByFileName = {};
fs.readFileSync(path.join(ONTOLOGY_FIXTURE_DIR_PATH, 'SHA256SUMS'), 'utf8')
	.split('\n')
	.filter(Boolean)
	.forEach((oneLine) => {
		const [shaText, fileName] = oneLine.split(/\s+/);
		recordedShaByFileName[fileName] = shaText;
	});
[ONTOLOGY_FILE_NAME, SHAPES_FILE_NAME].forEach((fileName) => {
	const actualSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ONTOLOGY_FIXTURE_DIR_PATH, fileName))).digest('hex');
	harness.equal(`fixture ${fileName} matches its recorded sha256`, actualSha, recordedShaByFileName[fileName]);
});

// =====================================================================================================================
harness.section('step 1 — finding 1 reproduced: the original pescldTurtleReader (read-only) refuses both ontology files');
// =====================================================================================================================
// Step 1's other claim -- the byte copy read the PESC SHACL TTL exactly as the original -- was proven at commit 5af3808b and
// retired at step 3, when the returned shape became triples (the copy no longer returns the original's shape by design).
const PESCLD_READER_PATH = path.join(__dirname, '..', '..', '..', 'forges', 'pescld', 'lib', 'pescldTurtleReader.js');
const pescldReader = require(PESCLD_READER_PATH);
harness.match('the original refuses educoreOntology.ttl at line 50', pescldReader.readTurtleText({ turtleText: ontologyTextFor(ONTOLOGY_FILE_NAME), sourceFileName: ONTOLOGY_FILE_NAME }).refusalText, /line 50: a statement subject is not an IRI reference/);
// MEASURED 43, not the work order's 42: the shapes text the fixture holds (sha 3ec00d98) is not the text finding 1 was read
// from; line 43 is the same construct (edc:PrefixEdc, a prefixed-name subject). Reported, not adjusted.
harness.match('the original refuses educoreOntologyShapes.ttl at line 43 (finding 1 says 42)', pescldReader.readTurtleText({ turtleText: ontologyTextFor(SHAPES_FILE_NAME), sourceFileName: SHAPES_FILE_NAME }).refusalText, /line 43: a statement subject is not an IRI reference/);

// =====================================================================================================================
harness.section('step 2 — a statement subject may be a prefixed name');
// =====================================================================================================================
const fixtureTextFor = (relativePath) => fs.readFileSync(path.join(FIXTURE_DIR_PATH, relativePath), 'utf8');
const readFixture = (candidateReader, relativePath) => candidateReader.readTurtleText({ turtleText: fixtureTextFor(relativePath), sourceFileName: path.basename(relativePath) });
// stepTwoFaultFor — '' when both ontology files read through and the small fixture yields its two subjects
const stepTwoFaultFor = (candidateReader) => {
	const unreadList = [ONTOLOGY_FILE_NAME, SHAPES_FILE_NAME]
		.map((fileName) => candidateReader.readTurtleText({ turtleText: ontologyTextFor(fileName), sourceFileName: fileName }).refusalText)
		.filter((refusalText) => refusalText !== undefined);
	if (unreadList.length) {
		return unreadList[0];
	}
	const fixtureResult = readFixture(candidateReader, 'subset/prefixedNameSubject.ttl');
	if (fixtureResult.refusalText !== undefined) {
		return fixtureResult.refusalText;
	}
	const subjectTextList = fixtureResult.tripleList.map((oneTriple) => oneTriple.subjectTerm.iri);
	return subjectTextList.join(' ') === 'https://example.org/ns/Thing https://example.org/ns/Other' ? '' : `subjects read as ${subjectTextList.join(' ')}`;
};
harness.equal('both ontology files read with no refusal, and a prefixed-name subject is read beside an IRI subject', stepTwoFaultFor(reader), '');
harness.match('a blank-node-label subject is refused by name', readFixture(reader, 'refusal/blankNodeLabelSubject.ttl').refusalText, /line 3: \[blankNodeLabel\] outside this reader's subset/);
runTwinList([{ twinName: 'prefixedNameSubjectRefused', find: 'const subjectIri = readIriOrPrefixedName();', replace: "const subjectIri = isAt('<') ? readIriText() : fail('a statement subject is not an IRI reference');" }], stepTwoFaultFor);

// =====================================================================================================================
harness.section('step 3 — triples, not text: prefixed names expanded, literals typed, collections as RDF lists');
// =====================================================================================================================
const EXPECTED_STEP_THREE_LINE_LIST = [
	'<https://example.org/ns/A> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <https://example.org/ns/Class> .',
	'<https://example.org/ns/A> <https://example.org/ns/label> "a"@en .',
	'<https://example.org/ns/A> <https://example.org/ns/label> "b"^^<http://www.w3.org/2001/XMLSchema#string> .',
	'<https://example.org/ns/A> <https://example.org/ns/note> "two\\nlines"^^<http://www.w3.org/2001/XMLSchema#string> .',
	'<https://example.org/ns/A> <https://example.org/ns/count> "3"^^<http://www.w3.org/2001/XMLSchema#integer> .',
	'<https://example.org/ns/A> <https://example.org/ns/flag> "true"^^<http://www.w3.org/2001/XMLSchema#boolean> .',
	'<https://example.org/ns/A> <https://example.org/ns/made> "2026-12-12"^^<http://www.w3.org/2001/XMLSchema#date> .',
	'<https://example.org/ns/A> <https://example.org/ns/p> <https://example.org/ns/B> .',
	'_:b0 <http://www.w3.org/1999/02/22-rdf-syntax-ns#first> <https://example.org/ns/X> .',
	'_:b0 <http://www.w3.org/1999/02/22-rdf-syntax-ns#rest> _:b1 .',
	'_:b1 <http://www.w3.org/1999/02/22-rdf-syntax-ns#first> "y"^^<http://www.w3.org/2001/XMLSchema#string> .',
	'_:b1 <http://www.w3.org/1999/02/22-rdf-syntax-ns#rest> <http://www.w3.org/1999/02/22-rdf-syntax-ns#nil> .',
	'<https://example.org/ns/L> <https://example.org/ns/items> _:b0 .',
	'<https://example.org/ns/L> <https://example.org/ns/none> <http://www.w3.org/1999/02/22-rdf-syntax-ns#nil> .',
];
// stepThreeFaultFor — '' when the fixture restates as exactly the expected N-Triples, in order
const stepThreeFaultFor = (candidateReader) => {
	const fixtureResult = readFixture(candidateReader, 'subset/triplesAndPrefixes.ttl');
	if (fixtureResult.refusalText !== undefined) {
		return fixtureResult.refusalText;
	}
	const actualLineList = fixtureResult.tripleList.map(candidateReader.nTriplesLineFor);
	const firstDifferenceIndex = EXPECTED_STEP_THREE_LINE_LIST.findIndex((expectedLine, lineIndex) => actualLineList[lineIndex] !== expectedLine);
	if (firstDifferenceIndex !== -1) {
		return `line ${firstDifferenceIndex}: expected ${EXPECTED_STEP_THREE_LINE_LIST[firstDifferenceIndex]} got ${actualLineList[firstDifferenceIndex]}`;
	}
	return actualLineList.length === EXPECTED_STEP_THREE_LINE_LIST.length ? '' : `${actualLineList.length} triples, expected ${EXPECTED_STEP_THREE_LINE_LIST.length}`;
};
harness.equal('the subset fixture restates as exactly the 14 expected triples', stepThreeFaultFor(reader), '');
const stepThreeLineNumberList = readFixture(reader, 'subset/triplesAndPrefixes.ttl').tripleList.map((oneTriple) => oneTriple.lineNumber);
harness.equal('each triple carries the line its object starts on', stepThreeLineNumberList.join(','), '4,5,5,6,8,9,10,11,12,12,12,12,12,12');
harness.match('an undeclared prefix is refused by name', reader.readTurtleText({ turtleText: 'nope:A nope:b nope:C .', sourceFileName: 'inline' }).refusalText, /line 1: \[malformedTurtle\] the prefix 'nope:' is not declared/);
runTwinList(
	[
		{ twinName: 'prefixNotExpanded', find: 'return iriByPrefix[prefixName] + nameMatch[0].slice(colonIndex + 1);', replace: 'return nameMatch[0];' },
		{ twinName: 'plainLiteralUntyped', find: "return { termKind: 'literal', lexicalForm, datatypeIri: IMPLIED_IRI_BY_NAME.xsdString };", replace: "return { termKind: 'literal', lexicalForm, datatypeIri: IMPLIED_IRI_BY_NAME.rdfLangString };" },
		{ twinName: 'listEndsWithoutNil', find: ': iriTermFor(IMPLIED_IRI_BY_NAME.rdfNil);\n\t\t\ttripleList', replace: ': mintBlankNode();\n\t\t\ttripleList' },
		{ twinName: 'emptyCollectionMintsNode', find: 'if (!itemTermList.length) {', replace: 'if (false) {' },
		{ twinName: 'longStringNewlineNotEscaped', find: "'\\n': '\\\\n', ", replace: '' },
	],
	stepThreeFaultFor,
);

// =====================================================================================================================
harness.section('steps 5 and 6 — the refusals: each construct outside the subset is refused by the NAME of its construct');
// =====================================================================================================================
// REFUSAL_CASE_LIST is the register README.md's refusal table is checked against (step 8). Each case is one fixture under
// fixtures/refusal/ whose only statement or directive is the construct, on line 3.
const REFUSAL_CASE_LIST = [
	{ fixtureFileName: 'blankNodeLabelSubject.ttl', constructName: 'blankNodeLabel' },
	{ fixtureFileName: 'blankNodeLabelObject.ttl', constructName: 'blankNodeLabel' },
	{ fixtureFileName: 'blankNodePropertyListObject.ttl', constructName: 'blankNodePropertyList' },
	{ fixtureFileName: 'anonymousBlankNodeSubject.ttl', constructName: 'blankNodePropertyList' },
	{ fixtureFileName: 'blankNodeInCollection.ttl', constructName: 'blankNodePropertyList' },
	{ fixtureFileName: 'collectionSubject.ttl', constructName: 'collectionSubject' },
	{ fixtureFileName: 'literalSubject.ttl', constructName: 'literalSubject' },
	{ fixtureFileName: 'numericLiteralSubject.ttl', constructName: 'literalSubject' },
	{ fixtureFileName: 'baseDirective.ttl', constructName: 'baseDirective' },
	{ fixtureFileName: 'sparqlBaseDirective.ttl', constructName: 'baseDirective' },
	{ fixtureFileName: 'sparqlPrefixDirective.ttl', constructName: 'sparqlPrefixDirective' },
	{ fixtureFileName: 'versionDirective.ttl', constructName: 'otherAtDirective' },
	{ fixtureFileName: 'rdf12TripleTerm.ttl', constructName: 'rdf12TripleSyntax' },
	{ fixtureFileName: 'rdf12ReifiedTripleSubject.ttl', constructName: 'rdf12TripleSyntax' },
	{ fixtureFileName: 'rdf12Annotation.ttl', constructName: 'rdf12TripleSyntax' },
	// step 6: the lexical refusals
	{ fixtureFileName: 'decimalLiteral.ttl', constructName: 'decimalLiteral' },
	{ fixtureFileName: 'decimalLeadingDot.ttl', constructName: 'decimalLiteral' },
	{ fixtureFileName: 'doubleLiteral.ttl', constructName: 'doubleLiteral' },
	{ fixtureFileName: 'singleQuotedString.ttl', constructName: 'singleQuotedString' },
	{ fixtureFileName: 'singleQuotedLongString.ttl', constructName: 'singleQuotedString' },
	{ fixtureFileName: 'relativeIri.ttl', constructName: 'relativeIri' },
	{ fixtureFileName: 'iriEscape.ttl', constructName: 'iriEscape' },
	{ fixtureFileName: 'prefixedNameLocalEscape.ttl', constructName: 'prefixedNameBeyondSubset' },
	{ fixtureFileName: 'prefixedNamePercent.ttl', constructName: 'prefixedNameBeyondSubset' },
	{ fixtureFileName: 'prefixedNameColonInLocal.ttl', constructName: 'prefixedNameBeyondSubset' },
	{ fixtureFileName: 'prefixedNameNonAscii.ttl', constructName: 'prefixedNameBeyondSubset' },
	{ fixtureFileName: 'prefixedNameDotInPrefix.ttl', constructName: 'prefixedNameBeyondSubset' },
	{ fixtureFileName: 'prefixedNameEmptyPrefixUsed.ttl', constructName: 'prefixedNameBeyondSubset' },
	{ fixtureFileName: 'emptyPrefix.ttl', constructName: 'emptyPrefix' },
	{ fixtureFileName: 'prefixRedeclared.ttl', constructName: 'prefixRedeclared' },
];
// refusalCaseFaultFor — '' when the case is refused at line 3 by its construct's name
const refusalCaseFaultFor = (candidateReader, oneCase) => {
	const readResult = readFixture(candidateReader, `refusal/${oneCase.fixtureFileName}`);
	if (readResult.refusalText === undefined) {
		return `read with no refusal (${readResult.tripleList.length} triples)`;
	}
	if (readResult.refusedConstructName !== oneCase.constructName || !/ line 3: /.test(readResult.refusalText)) {
		return `refused for the wrong reason: ${readResult.refusalText}`;
	}
	return '';
};
REFUSAL_CASE_LIST.forEach((oneCase) => harness.equal(`refusal test [${oneCase.constructName}] ${oneCase.fixtureFileName}: refused by name at line 3`, refusalCaseFaultFor(reader, oneCase), ''));
// the acceptance asks the output (not only -verbose) to name a refusal test for each construct README.md lists: one line each
Object.keys(reader.OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT).forEach((constructName) => {
	const caseList = REFUSAL_CASE_LIST.filter((oneCase) => oneCase.constructName === constructName);
	const failedCount = caseList.filter((oneCase) => refusalCaseFaultFor(reader, oneCase) !== '').length;
	harness.note(`refusal test [${constructName}]: ${caseList.length - failedCount} of ${caseList.length} refused by name (${caseList.map((oneCase) => oneCase.fixtureFileName).join(', ')})`);
});
harness.ok('every refusal case names a construct the reader declares', REFUSAL_CASE_LIST.every((oneCase) => reader.OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT[oneCase.constructName] !== undefined));
harness.equal(
	'every construct the reader declares has at least one refusal case',
	Object.keys(reader.OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT).filter((constructName) => !REFUSAL_CASE_LIST.some((oneCase) => oneCase.constructName === constructName)).join(', '),
	'',
);
// refusalRegisterFaultFor — the first failing case's fault, for a twin
const refusalRegisterFaultFor = (candidateReader) =>
	REFUSAL_CASE_LIST.map((oneCase) => {
		const caseFault = refusalCaseFaultFor(candidateReader, oneCase);
		return caseFault ? `${oneCase.fixtureFileName}: ${caseFault}` : '';
	}).find(Boolean) || '';
runTwinList(
	[
		{ twinName: 'blankNodeLabelRuleDropped', find: "	{ startPattern: /^_:/, constructName: 'blankNodeLabel' },\n", replace: '' },
		{ twinName: 'annotationNotChecked', find: "if (isAt('{|')) {", replace: 'if (false) {' },
		{ twinName: 'baseFallsToGenericAtRule', find: "	{ startPattern: /^@base\\b/, constructName: 'baseDirective' },\n", replace: '' },
		{ twinName: 'relativeIriAccepted', find: "if (!IRI_SCHEME_RE.test(iriText)) {", replace: 'if (false) {' },
		{ twinName: 'nameContinuationUnchecked', find: 'if (NAME_CONTINUES_RE.test(', replace: 'if (false && NAME_CONTINUES_RE.test(' },
		{ twinName: 'prefixRedeclarationAccepted', find: "if (Object.prototype.hasOwnProperty.call(iriByPrefix, prefixMatch[1])) {", replace: 'if (false) {' },
		{ twinName: 'decimalReadAsInteger', find: "	{ startPattern: DECIMAL_RE, constructName: 'decimalLiteral' },\n", replace: '' },
		{ twinName: 'statementStartRulesIgnored', find: 'refusedRuleAt(REFUSED_TERM_START_RULE_LIST.concat(REFUSED_STATEMENT_START_RULE_LIST))', replace: 'refusedRuleAt(REFUSED_TERM_START_RULE_LIST)' },
	],
	refusalRegisterFaultFor,
);

// =====================================================================================================================
harness.section("step 7 — the keywords a, true, false and the ';' forms read as Turtle 1.1 reads them");
// =====================================================================================================================
// the six triples rdflib 7.6.0 reads from the fixture (also compared live in test-turtleReaderIndependent)
const EXPECTED_STEP_SEVEN_LINE_LIST = [
	'<https://example.org/a/x> <https://example.org/ns/p> "false"^^<http://www.w3.org/2001/XMLSchema#boolean> .',
	'<https://example.org/ns/s> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <https://example.org/ns/C> .',
	'<https://example.org/ns/s> <https://example.org/ns/p> "true"^^<http://www.w3.org/2001/XMLSchema#boolean> .',
	'<https://example.org/ns/s> <https://example.org/ns/p> <https://example.org/true/x> .',
	'<https://example.org/ns/t> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <https://example.org/ns/D> .',
	'<https://example.org/ns/t> <https://example.org/ns/q> <https://example.org/a/y> .',
];
const stepSevenFaultFor = (candidateReader) => {
	const fixtureResult = readFixture(candidateReader, 'subset/keywordsAndPunctuation.ttl');
	if (fixtureResult.refusalText !== undefined) {
		return fixtureResult.refusalText;
	}
	const actualText = fixtureResult.tripleList.map(candidateReader.nTriplesLineFor).sort().join('\n');
	return actualText === EXPECTED_STEP_SEVEN_LINE_LIST.join('\n') ? '' : `read as:\n${actualText}`;
};
harness.equal('the keyword fixture reads as the six triples rdflib reads', stepSevenFaultFor(reader), '');
runTwinList(
	[
		{ twinName: 'keywordAMustBeFollowedBySpace', find: "if (isKeywordAt('a')) {", replace: "if (/^a\\s/.test(turtleText.slice(cursor))) {" },
		{ twinName: 'booleanEndsAtWordBoundary', find: "const booleanText = ['true', 'false'].find((keywordText) => isKeywordAt(keywordText));", replace: "const booleanText = ['true', 'false'].find((keywordText) => new RegExp(`^${keywordText}\\\\b`).test(turtleText.slice(cursor)));" },
		{ twinName: 'semicolonMayNotRepeat', find: "while (isAt(';')) {\n\t\t\t\tcursor += 1;\n\t\t\t\tskipSpace();\n\t\t\t}", replace: 'cursor += 1;' },
	],
	stepSevenFaultFor,
);

// =====================================================================================================================
harness.section('step 8 — string forms: every escape, non-ASCII text, quotes inside a long string, tags and datatypes');
// =====================================================================================================================
// the lexical forms, written here as JavaScript strings (an independent spelling of what the Turtle escapes mean); rdflib's
// agreement is measured live in test-turtleReaderIndependent
const EXPECTED_STEP_EIGHT_OBJECT_LIST = [
	{ termKind: 'literal', lexicalForm: 'tab\there\nnewline\rreturn\bback\fform"quote\'apos\\backslash', datatypeIri: 'http://www.w3.org/2001/XMLSchema#string' },
	{ termKind: 'literal', lexicalForm: 'café \u{1F600}', datatypeIri: 'http://www.w3.org/2001/XMLSchema#string' },
	{ termKind: 'literal', lexicalForm: 'café — naïve', datatypeIri: 'http://www.w3.org/2001/XMLSchema#string' },
	{ termKind: 'literal', lexicalForm: 'a "quoted" word\nand ""two"" quotes', datatypeIri: 'http://www.w3.org/2001/XMLSchema#string' },
	{ termKind: 'literal', lexicalForm: '', datatypeIri: 'http://www.w3.org/2001/XMLSchema#string' },
	{ termKind: 'literal', lexicalForm: 'colour', datatypeIri: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#langString', languageTag: 'en-GB' },
	{ termKind: 'literal', lexicalForm: '7', datatypeIri: 'http://www.w3.org/2001/XMLSchema#nonNegativeInteger' },
];
const stepEightFaultFor = (candidateReader) => {
	const fixtureResult = readFixture(candidateReader, 'subset/stringsAndEscapes.ttl');
	if (fixtureResult.refusalText !== undefined) {
		return fixtureResult.refusalText;
	}
	const differingIndex = EXPECTED_STEP_EIGHT_OBJECT_LIST.findIndex((expectedObject, objectIndex) => JSON.stringify(fixtureResult.tripleList[objectIndex] && fixtureResult.tripleList[objectIndex].objectTerm) !== JSON.stringify(expectedObject));
	if (differingIndex !== -1) {
		return `object ${differingIndex}: ${JSON.stringify(fixtureResult.tripleList[differingIndex] && fixtureResult.tripleList[differingIndex].objectTerm)}`;
	}
	return fixtureResult.tripleList.length === EXPECTED_STEP_EIGHT_OBJECT_LIST.length ? '' : `${fixtureResult.tripleList.length} triples`;
};
harness.equal('the strings fixture reads as the seven expected literals', stepEightFaultFor(reader), '');
const surrogateFaultFor = (candidateReader) => {
	const refusalText = candidateReader.readTurtleText({ turtleText: '@prefix ex: <https://example.org/ns/> .\nex:s ex:p "\\uD800" .', sourceFileName: 'inline' }).refusalText;
	return /line 2: \[malformedTurtle\] a \\u escape names no character/.test(refusalText || '') ? '' : `not refused as a surrogate: ${refusalText}`;
};
harness.equal('a \\u escape naming a surrogate is refused as malformed', surrogateFaultFor(reader), '');
runTwinList([{ twinName: 'surrogateEscapeAccepted', find: 'if ((codePoint >= 0xd800 && codePoint <= 0xdfff) || codePoint > 0x10ffff) {', replace: 'if (codePoint > 0x10ffff) {' }], surrogateFaultFor);
runTwinList(
	[
		{ twinName: 'backspaceEscapeDropped', find: " b: '\\b',", replace: " b: 'b'," },
		{ twinName: 'longUnicodeEscapeReadAsShort', find: "const hexLength = escapedChar === 'u' ? 4 : 8;", replace: 'const hexLength = 4;' },
		{ twinName: 'languageSubtagCut', find: 'const LANGUAGE_TAG_RE = /^@[A-Za-z]+(-[A-Za-z0-9]+)*/;', replace: 'const LANGUAGE_TAG_RE = /^@[A-Za-z]+/;' },
		{ twinName: 'longStringEndsAtFirstQuote', find: `const quoteText = isAt('""\"') ? '""\"' : '"';`, replace: `const quoteText = '"';` },
	],
	stepEightFaultFor,
);

// =====================================================================================================================
harness.section('step 9 — the construct census: what the two ontology files use, found by program, all inside the subset');
// =====================================================================================================================
// An INDEPENDENT lexer: the token classes of the Turtle 1.1 grammar (section 6.5 terminals, plus the RDF 1.2 additions), sharing
// no code with the reader. It lexes every byte of a file into named token kinds; the census is the count per kind. A kind outside
// SUBSET_TOKEN_KIND_LIST in either ontology file fails here by name, so a new construct in a later ontology text is found by this
// test, not by eye. Ordered: the first pattern that matches at a position wins.
const CENSUS_TOKEN_RULE_LIST = [
	{ tokenKind: 'comment', tokenPattern: /#[^\n]*/y },
	{ tokenKind: 'whitespace', tokenPattern: /\s+/y },
	{ tokenKind: 'stringLongDoubleQuote', tokenPattern: /"""(?:(?:"|"")?(?:[^"\\]|\\[\s\S]))*"""/y },
	{ tokenKind: 'stringLongSingleQuote', tokenPattern: /'''(?:(?:'|'')?(?:[^'\\]|\\[\s\S]))*'''/y },
	{ tokenKind: 'stringDoubleQuote', tokenPattern: /"(?:[^"\\\n\r]|\\.)*"/y },
	{ tokenKind: 'stringSingleQuote', tokenPattern: /'(?:[^'\\\n\r]|\\.)*'/y },
	{ tokenKind: 'tripleTermOrReifiedTriple', tokenPattern: /<<\(?|\)?>>/y },
	{ tokenKind: 'annotationBlock', tokenPattern: /\{\||\|\}/y },
	{ tokenKind: 'iriReferenceWithEscape', tokenPattern: /<[^<>"{}|^`\x00-\x20]*\\[uU][^<>"{}|^`\x00-\x20]*>/y },
	{ tokenKind: 'iriReference', tokenPattern: /<[^<>"{}|^`\\\x00-\x20]*>/y },
	{ tokenKind: 'prefixDirective', tokenPattern: /@prefix\b/y },
	{ tokenKind: 'baseDirective', tokenPattern: /@base\b/y },
	{ tokenKind: 'languageTag', tokenPattern: /@[a-zA-Z]+(?:-[a-zA-Z0-9]+)*/y },
	{ tokenKind: 'sparqlPrefixDirective', tokenPattern: /PREFIX(?=\s)/iy },
	{ tokenKind: 'sparqlBaseDirective', tokenPattern: /BASE(?=\s)/iy },
	{ tokenKind: 'doubleNumber', tokenPattern: /[+-]?(?:[0-9]+\.[0-9]*[eE][+-]?[0-9]+|\.[0-9]+[eE][+-]?[0-9]+|[0-9]+[eE][+-]?[0-9]+)/y },
	{ tokenKind: 'decimalNumber', tokenPattern: /[+-]?[0-9]*\.[0-9]+/y },
	{ tokenKind: 'integerNumber', tokenPattern: /[+-]?[0-9]+/y },
	{ tokenKind: 'blankNodeLabel', tokenPattern: /_:[\p{L}\p{N}_](?:[\p{L}\p{N}_.\-]*[\p{L}\p{N}_\-])?/uy },
	{ tokenKind: 'prefixedName', tokenPattern: /(?:\p{L}(?:[\p{L}\p{N}_.\-]*[\p{L}\p{N}_\-])?)?:(?:(?:[\p{L}\p{N}_:]|%[0-9A-Fa-f]{2}|\\[_~.\-!$&'()*+,;=/?#@%])(?:(?:[\p{L}\p{N}_.:\-]|%[0-9A-Fa-f]{2}|\\[_~.\-!$&'()*+,;=/?#@%])*(?:[\p{L}\p{N}_:\-]|%[0-9A-Fa-f]{2}|\\[_~.\-!$&'()*+,;=/?#@%]))?)?/uy },
	{ tokenKind: 'booleanKeyword', tokenPattern: /(?:true|false)(?![\p{L}\p{N}_:\-])/uy },
	{ tokenKind: 'typeKeywordA', tokenPattern: /a(?![\p{L}\p{N}_:\-])/uy },
	{ tokenKind: 'datatypeMark', tokenPattern: /\^\^/y },
	{ tokenKind: 'anonymousBlankNode', tokenPattern: /\[\s*\]/y },
	{ tokenKind: 'punctuation', tokenPattern: /[[\]();,.]/y },
];
// the subset, as census kinds (a prefixed name is split by what its characters are; punctuation by which mark it is)
const SUBSET_TOKEN_KIND_LIST = ['comment', 'whitespace', 'stringLongDoubleQuote', 'stringDoubleQuote', 'iriReference', 'prefixDirective', 'languageTag', 'integerNumber', 'prefixedNameInSubset', 'booleanKeyword', 'typeKeywordA', 'datatypeMark', 'punctuation .', 'punctuation ;', 'punctuation ,', 'punctuation (', 'punctuation )'];
// constructCensusFor(turtleText) → { countByTokenKind, unlexedText }
const constructCensusFor = (turtleText) => {
	const countByTokenKind = {};
	let censusCursor = 0;
	while (censusCursor < turtleText.length) {
		const matchedRule = CENSUS_TOKEN_RULE_LIST.find((oneRule) => {
			oneRule.tokenPattern.lastIndex = censusCursor;
			return oneRule.tokenPattern.test(turtleText);
		});
		if (matchedRule === undefined) {
			return { countByTokenKind, unlexedText: turtleText.slice(censusCursor, censusCursor + 40) };
		}
		const tokenText = turtleText.slice(censusCursor, matchedRule.tokenPattern.lastIndex);
		const isSubsetPrefixedName = /^[A-Za-z][A-Za-z0-9_-]*:(?:[A-Za-z0-9_.-]*[A-Za-z0-9_-])?$/.test(tokenText);
		const censusKindByRuleKind = { punctuation: `punctuation ${tokenText}`, prefixedName: isSubsetPrefixedName ? 'prefixedNameInSubset' : 'prefixedNameBeyondSubset' };
		const censusKind = censusKindByRuleKind[matchedRule.tokenKind] !== undefined ? censusKindByRuleKind[matchedRule.tokenKind] : matchedRule.tokenKind;
		countByTokenKind[censusKind] = (countByTokenKind[censusKind] || 0) + 1;
		censusCursor = matchedRule.tokenPattern.lastIndex;
	}
	return { countByTokenKind, unlexedText: '' };
};
// censusFaultFor — '' when every byte lexes and every kind found is in the subset
const censusFaultFor = (turtleText) => {
	const census = constructCensusFor(turtleText);
	if (census.unlexedText) {
		return `the census lexer cannot lex ${JSON.stringify(census.unlexedText)}`;
	}
	const outsideKindList = Object.keys(census.countByTokenKind).filter((tokenKind) => !SUBSET_TOKEN_KIND_LIST.includes(tokenKind));
	return outsideKindList.length ? `kinds outside the subset: ${outsideKindList.join(', ')}` : '';
};
[ONTOLOGY_FILE_NAME, SHAPES_FILE_NAME].forEach((fileName) => {
	const census = constructCensusFor(ontologyTextFor(fileName));
	harness.note(`${fileName} census: ${Object.keys(census.countByTokenKind).sort().map((tokenKind) => `${tokenKind} ${census.countByTokenKind[tokenKind]}`).join('; ')}`);
	harness.equal(`${fileName}: every byte lexes and every construct used is inside the subset`, censusFaultFor(ontologyTextFor(fileName)), '');
});
// the census's own twins: it must SEE an outside construct, so each LEXICAL refusal fixture must show a kind outside the subset.
// The rest are refusals of a token in the wrong place or of a declaration's meaning, which no lexer sees; the reader's refusal
// register (steps 5 and 6) covers them.
const NOT_LEXICAL_REFUSAL_FIXTURE_LIST = ['prefixRedeclared.ttl', 'emptyPrefix.ttl', 'literalSubject.ttl', 'numericLiteralSubject.ttl', 'collectionSubject.ttl', 'relativeIri.ttl', 'versionDirective.ttl'];
const censusBlindList = fs
	.readdirSync(path.join(FIXTURE_DIR_PATH, 'refusal'))
	.filter((fileName) => fileName.endsWith('.ttl') && !NOT_LEXICAL_REFUSAL_FIXTURE_LIST.includes(fileName))
	.filter((fileName) => censusFaultFor(fixtureTextFor(`refusal/${fileName}`)) === '');
harness.equal('the census sees an outside construct in every lexical refusal fixture (it is not blind)', censusBlindList.join(', '), '');

// =====================================================================================================================
harness.section('step 10 — README.md states the subset and the refusals the code holds');
// =====================================================================================================================
const README_PATH = path.join(__dirname, '..', 'README.md');
// readmeRefusalRowList — the rows of the README's refusal table: { constructName, fixtureNameList }
const readmeRefusalRowListFor = (readmeText) =>
	readmeText
		.split('\n')
		.map((oneLine) => oneLine.match(/^\| `([A-Za-z0-9]+)` \|.*\| ([A-Za-z0-9, ]+) \|$/))
		.filter((rowMatch) => rowMatch !== null)
		.map((rowMatch) => ({ constructName: rowMatch[1], fixtureNameList: rowMatch[2].split(',').map((oneName) => `${oneName.trim()}.ttl`) }));
const readmeFaultFor = (readmeText) => {
	const rowList = readmeRefusalRowListFor(readmeText);
	const readmeConstructText = rowList.map((oneRow) => oneRow.constructName).sort().join(', ');
	const readerConstructText = Object.keys(reader.OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT).sort().join(', ');
	if (readmeConstructText !== readerConstructText) {
		return `README names [${readmeConstructText}], the reader declares [${readerConstructText}]`;
	}
	const readmeCaseText = rowList.flatMap((oneRow) => oneRow.fixtureNameList.map((fixtureFileName) => `${oneRow.constructName}:${fixtureFileName}`)).sort().join(', ');
	const registerCaseText = REFUSAL_CASE_LIST.map((oneCase) => `${oneCase.constructName}:${oneCase.fixtureFileName}`).sort().join(', ');
	return readmeCaseText === registerCaseText ? '' : `README fixtures [${readmeCaseText}] differ from the refusal register [${registerCaseText}]`;
};
const readmeText = fs.readFileSync(README_PATH, 'utf8');
harness.equal(`README's refusal table names the reader's ${Object.keys(reader.OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT).length} constructs and exactly the register's ${REFUSAL_CASE_LIST.length} fixtures`, readmeFaultFor(readmeText), '');
harness.ok('the README-check is not blind: a README missing one row fails it', readmeFaultFor(readmeText.replace(/^\| `prefixRedeclared` \|.*$/m, '')) !== '');
harness.ok('the README-check is not blind: a README naming a fixture the register lacks fails it', readmeFaultFor(readmeText.replace('| relativeIri |', '| relativeIri, relativeIriTwo |')) !== '');
// the README's claims about the shape, held to the code
const stepTenRead = readFixture(reader, 'subset/collectionsAndNumbers.ttl');
const stepTenLineList = (stepTenRead.tripleList || []).map(reader.nTriplesLineFor);
harness.equal('a triple stated twice is listed twice (the reader does not deduplicate)', stepTenLineList.filter((oneLine) => oneLine === '<https://example.org/ns/s> <https://example.org/ns/twice> <https://example.org/ns/o> .').length, 2);
harness.equal("an integer's lexical form is kept as written", stepTenLineList.filter((oneLine) => /"(\+5|-0|007)"\^\^/.test(oneLine)).length, 3);
harness.equal('nested collections, one holding ( ), mint one node per item: 3 + 3 + 1 = 7', new Set(stepTenRead.tripleList.filter((oneTriple) => oneTriple.subjectTerm.termKind === 'blankNode').map((oneTriple) => oneTriple.subjectTerm.blankNodeLabel)).size, 7);

// =====================================================================================================================
harness.section('step 11 — the self-audit: an invalid call and an unknown term kind are refused by name, never defaulted');
// =====================================================================================================================
const invalidCallFaultFor = (candidateReader) => {
	const callResultList = [candidateReader.readTurtleText({ sourceFileName: 'x.ttl' }), candidateReader.readTurtleText({ turtleText: '', sourceFileName: '' }), candidateReader.readTurtleText()];
	const unrefusedIndex = callResultList.findIndex((callResult) => callResult.refusedConstructName !== 'invalidCall');
	return unrefusedIndex === -1 ? '' : `call ${unrefusedIndex} gave ${JSON.stringify(callResultList[unrefusedIndex]).slice(0, 120)}`;
};
harness.equal('absent turtleText, an empty sourceFileName and no argument at all are each refused as [invalidCall]', invalidCallFaultFor(reader), '');
const unknownTermKindFaultFor = (candidateReader) => {
	let thrownMessage = '';
	try {
		candidateReader.nTriplesLineFor({ subjectTerm: { termKind: 'iri', iri: 'https://example.org/s' }, predicateIri: 'https://example.org/p', objectTerm: { termKind: 'quotedTriple' } });
	} catch (thrownError) {
		thrownMessage = thrownError.message;
	}
	return /a term of kind 'quotedTriple' is not one of: iri, blankNode, literal/.test(thrownMessage) ? '' : `not thrown by name: ${JSON.stringify(thrownMessage)}`;
};
harness.equal('nTriplesLineFor throws by name on a term kind the reader never makes', unknownTermKindFaultFor(reader), '');
runTwinList(
	[
		{ twinName: 'invalidCallNotChecked', find: "if (typeof turtleText !== 'string' || typeof sourceFileName !== 'string' || sourceFileName === '') {", replace: "if (typeof turtleText !== 'string') {" },
		{ twinName: 'unknownTermWrittenAsLiteral', find: '? N_TRIPLES_WRITER_BY_TERM_KIND[oneTerm.termKind] : undefined;', replace: '? N_TRIPLES_WRITER_BY_TERM_KIND[oneTerm.termKind] || N_TRIPLES_WRITER_BY_TERM_KIND.iri : undefined;' },
	],
	(mutatedReader) => invalidCallFaultFor(mutatedReader) || unknownTermKindFaultFor(mutatedReader),
);

harness.report();
