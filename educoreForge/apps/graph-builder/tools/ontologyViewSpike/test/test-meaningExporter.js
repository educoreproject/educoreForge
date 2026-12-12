#!/usr/bin/env node
'use strict';

// test-meaningExporter.js — step 5: a meaning row becomes view triples by the rule, on hand-made rows (fixtures/meaningRows.json).
//
// PROVES:
//   (a) each meaning is typed edc:Meaning at its stored IRI, edc:inHub its hub's view IRI, edc:meaningKind the member whose
//       skos:notation is its referenceTier; each slot edge HAS_{HUB}_X becomes the slot property to the MINTED element IRI
//   (b) {HUB} expands to the meaning's own hub (a CTDL meaning's HAS_CTDL_RANGE edges are carried, three of them)
//   (c) the slice: under edc:MeaningShape's terms, edc:propertyName is NOT written; under DenormalizedPropertyNameShape's it is
//   (d) refusals by name: an unknown referenceTier, an edge type the rule does not carry, a _source no StandardDefinition carries
// RED TWINS: the slice ignored; an unknown edge silently dropped; {HUB} always CEDS.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: meaning rows to view triples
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
const { spikeConfig, SPIKE_DIRECTORY_PATH, runPython, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'meaningExporter.js');
const viewRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const turtleFacts = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]).stdoutText);
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'meaningRows.json'), 'utf8'));
const termSetForShape = (shapeCurie) => new Set(turtleFacts.termList.filter((oneTerm) => oneTerm.usedByShapeList.indexOf(shapeCurie) !== -1).map((oneTerm) => oneTerm.term));
const cloneOf = (anything) => JSON.parse(JSON.stringify(anything));

const EDC = 'https://w3id.org/EDUcore/';
const [TERM_ROW, PROPERTY_ROW, , CTDL_ROW] = fixture.meaningRowList;

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { makeMeaningExporter } = require(modulePath);
	const exporter = makeMeaningExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixture.standardVersionBySourceKey, termCurieSet: termSetForShape('edc:MeaningShape') });
	const denormalizedExporter = makeMeaningExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixture.standardVersionBySourceKey, termCurieSet: termSetForShape('edc:DenormalizedPropertyNameShape') });
	const resultList = fixture.meaningRowList.map((oneRow) => exporter.meaningLinesOf(oneRow));
	const allLineText = resultList.map((one) => one.lineList.join('\n')).join('\n');
	const allRefusalList = resultList.reduce((soFar, one) => soFar.concat(one.refusalList), []);
	const termLineText = resultList[0].lineList.join('\n');
	const ctdlLineList = resultList[3].lineList;
	const badTier = cloneOf(TERM_ROW);
	badTier.referenceTier = 'terms';
	const badEdge = cloneOf(TERM_ROW);
	badEdge.outEdgeList.push({ edgeType: 'HAS_CEDS_COLOUR', targetStableId: 'https://w3id.org/CEDStandards/terms/P000033', targetSource: 'CEDS', targetRole: 'DmeProperty' });
	const badSource = cloneOf(TERM_ROW);
	badSource.outEdgeList[0].targetSource = 'CEDSX';
	const hubLines = exporter.hubLinesOf(fixture.hubRowList);
	return [
		check('the fixture rows export with no refusal', allRefusalList.length === 0, allRefusalList.join('\n')),
		check('a meaning is typed edc:Meaning at its stored IRI', termLineText.indexOf(`<${TERM_ROW.stableId}> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${EDC}Meaning> .`) !== -1, termLineText),
		check('inHub is the hub view IRI', termLineText.indexOf(`<${EDC}inHub> <urn:educore:view:hub/CEDS/14.0.0.0> .`) !== -1, termLineText),
		check('referenceTier "term" becomes edc:termMeaning', termLineText.indexOf(`<${EDC}meaningKind> <${EDC}termMeaning> .`) !== -1, termLineText),
		check('the term slot is the MINTED CEDS element IRI', termLineText.indexOf(`<${EDC}termSlot> <${EDC}CEDS/14.0.0.0/ceds:P000033> .`) !== -1, termLineText),
		check('a property meaning points at its term meaning', resultList[1].lineList.join('\n').indexOf(`<${EDC}hasTermMeaning> <${TERM_ROW.stableId}> .`) !== -1, resultList[1].lineList.join('\n')),
		check('{HUB} expands to the meaning\'s own hub: three CTDL ranges carried', ctdlLineList.filter((line) => line.indexOf(`<${EDC}rangeSlot>`) !== -1).length === 3, ctdlLineList.join('\n')),
		check('a CTDL element mints under CTDL and its version', ctdlLineList.join('\n').indexOf(`<${EDC}CTDL/Release%2020260927/ceterms:Diploma>`) !== -1, ctdlLineList.join('\n')),
		check('the MeaningShape slice leaves edc:propertyName out', allLineText.indexOf(`${EDC}propertyName`) === -1, 'propertyName written'),
		check('the DenormalizedPropertyNameShape slice writes edc:propertyName as a plain literal', denormalizedExporter.meaningLinesOf(PROPERTY_ROW).lineList.join('\n').indexOf(`<${EDC}propertyName> "Birthdate" .`) !== -1, denormalizedExporter.meaningLinesOf(PROPERTY_ROW).lineList.join('\n')),
		check('an unknown referenceTier is refused by name', exporter.meaningLinesOf(badTier).refusalList.some((text) => /"terms" is the skos:notation of 0 members/.test(text)), JSON.stringify(exporter.meaningLinesOf(badTier).refusalList)),
		check('an edge type the rule does not carry is refused by name', exporter.meaningLinesOf(badEdge).refusalList.some((text) => /HAS_CEDS_COLOUR/.test(text)), JSON.stringify(exporter.meaningLinesOf(badEdge).refusalList)),
		check('a refused meaning writes no line at all', exporter.meaningLinesOf(badEdge).lineList.length === 0, JSON.stringify(exporter.meaningLinesOf(badEdge).lineList)),
		check('a _source no StandardDefinition carries is refused by name', exporter.meaningLinesOf(badSource).refusalList.some((text) => /CEDSX/.test(text)), JSON.stringify(exporter.meaningLinesOf(badSource).refusalList)),
		check('each hub is typed edc:Hub', hubLines.lineList.length === 2 && hubLines.lineList[1] === `<urn:educore:view:hub/CTDL/Release%2020260927> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${EDC}Hub> .`, JSON.stringify(hubLines)),
		check('a CTDL row carries its own CTDL meaning IRI', CTDL_ROW.stableId.indexOf('CTDL/hub/Release_20260927') !== -1, CTDL_ROW.stableId),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'refusedMeaningPartlyWritten', fromText: 'return refusalList.length > 0 ? { lineList: [], refusalList } : { lineList, refusalList };', toText: 'return { lineList, refusalList };', expectRedLabel: 'a refused meaning writes no line at all' },
		{ twinName: 'sliceIgnored', fromText: 'const inSlice = (termCurie) => termCurieSet.has(termCurie);', toText: 'const inSlice = () => true;', expectRedLabel: 'the MeaningShape slice leaves edc:propertyName out' },
		{ twinName: 'unknownEdgeDropped', fromText: 'refusalList.push(`meaningExporter REFUSED: ${oneMeaning.stableId} has an outgoing', toText: '(() => {})(`meaningExporter REFUSED: ${oneMeaning.stableId} has an outgoing', expectRedLabel: 'an edge type the rule does not carry is refused by name' },
		{ twinName: 'hubAlwaysCeds', fromText: "oneSlotRow.carrier.edgeTypeTemplate.replace('{HUB}', oneHub.hubName)", toText: "oneSlotRow.carrier.edgeTypeTemplate.replace('{HUB}', 'CEDS')", expectRedLabel: 'the fixture rows export with no refusal' },
	],
});
harness.report();
