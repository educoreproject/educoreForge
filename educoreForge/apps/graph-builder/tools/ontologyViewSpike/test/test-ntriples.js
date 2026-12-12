#!/usr/bin/env node
'use strict';

// test-ntriples.js — step 4: the N-Triples writer, checked by a second opinion (rdflib reads back what it writes).
//
// PROVES:
//   (a) literals holding a quote, a backslash, a newline, a tab, a carriage return and non-ASCII text read back exactly
//   (b) every literal is plain (no language tag, no datatype other than xsd:string): the view's literal rule
//   (c) an IRI holding a space or '<' is REFUSED, never silently re-encoded; a relative IRI is refused
// RED TWINS: quotes not escaped; backslashes not escaped; the space check dropped.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: N-Triples writing, read back by rdflib
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
const fs = require('fs');
const path = require('path');
const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(TREE_ROOT, 'test', 'testLib', 'harness'))(moduleName);
const { SPIKE_DIRECTORY_PATH, scratchDirectoryPath, runPython, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'ntriples.js');
const TRICKY_TEXT_LIST = ['say "hi"', 'back\\slash', 'two\nlines', 'tab\there', 'cr\rhere', 'Café — naïve ✓', 'ends with \\'];

let twinCounter = 0;
const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const ntriples = require(modulePath);
	const lineList = TRICKY_TEXT_LIST.map((text, textIndex) => ntriples.tripleLineOf(`https://example.org/s${textIndex}`, 'https://example.org/p', ntriples.plainLiteralTermOf(text).termText).lineText);
	twinCounter += 1;
	const filePath = path.join(scratchDirectoryPath, `tricky-${twinCounter}.nt`);
	fs.writeFileSync(filePath, `${lineList.join('\n')}\n`);
	const read = runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'parseCheck.py'), [filePath]);
	const parsed = read.exitStatus === 0 ? JSON.parse(read.stdoutText) : { tripleCount: -1, literalList: [], literalHasLanguageOrDatatypeList: [] };
	return [
		check('rdflib reads the file', read.exitStatus === 0, read.stderrText),
		check('every tricky literal reads back exactly', JSON.stringify(parsed.literalList) === JSON.stringify([...TRICKY_TEXT_LIST].sort()), `${JSON.stringify(parsed.literalList)} vs ${JSON.stringify([...TRICKY_TEXT_LIST].sort())}`),
		check('every literal is plain', parsed.tripleCount === TRICKY_TEXT_LIST.length && parsed.literalHasLanguageOrDatatypeList.length === 0, JSON.stringify(parsed)),
		check('an IRI holding a space is refused', /REFUSED/.test(ntriples.iriTermOf('https://example.org/a b').error || ''), 'accepted'),
		check('an IRI holding < is refused', /REFUSED/.test(ntriples.iriTermOf('https://example.org/a<b').error || ''), 'accepted'),
		check('a relative IRI is refused', /REFUSED/.test(ntriples.iriTermOf('ceds:P000033/x y').error || ntriples.iriTermOf('P000033').error || ''), 'accepted'),
		check('a view-only urn IRI is accepted', ntriples.iriTermOf('urn:educore:view:hub/CTDL/Release%2020260927').termText === '<urn:educore:view:hub/CTDL/Release%2020260927>', 'refused'),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'quotesNotEscaped', fromText: "if (character === '\"') { return '\\\\\"'; }", toText: "if (character === '\"') { return '\"'; }", expectRedLabel: 'rdflib reads the file' },
		{ twinName: 'backslashNotEscaped', fromText: "if (character === '\\\\') { return '\\\\\\\\'; }", toText: "if (character === '\\\\') { return '\\\\'; }", expectRedLabel: 'every tricky literal reads back exactly' },
		{ twinName: 'spaceAllowedInIri', fromText: '\\x20<>', toText: '\\x1f<>', expectRedLabel: 'an IRI holding a space is refused' },
	],
});
harness.report();
