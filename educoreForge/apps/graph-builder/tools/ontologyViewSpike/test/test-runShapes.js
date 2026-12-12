#!/usr/bin/env node
'use strict';

// test-runShapes.js — step 6: the pySHACL runner (lib/runShapes.py) on view slices written by the meaning exporter from the
// fixture rows.
//
// PROVES:
//   (a) the fixture's meanings conform to edc:MeaningShape (pySHACL 0.40.2 on rdflib 7.6.0, measured and printed)
//   (b) a planted wrong kind (a term meaning stored as 'value') is REPORTED under edc:MeaningShape, at that meaning
//   (c) only the named shapes run: an element with no elementOf in the same file is NOT reported when only MeaningShape is
//       named, and IS reported under edc:ElementShape when that shape is named
//   (d) a deactivated shape is refused by name; time and peak memory are measured numbers, not absent
// RED TWINS: every shape in the file run; the deactivated refusal dropped; violations not attributed to their top shape.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the pySHACL runner runs exactly the named shapes and reports by measurement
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
const { spikeConfig, SPIKE_DIRECTORY_PATH, scratchDirectoryPath, runPython, runChecksWithTwins, check } = require('./testSupport');
const { makeMeaningExporter } = require(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'meaningExporter'));

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'runShapes.py');
const viewRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const turtleFacts = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]).stdoutText);
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'meaningRows.json'), 'utf8'));
const EDC = 'https://w3id.org/EDUcore/';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

const termCurieSet = new Set(turtleFacts.termList.filter((oneTerm) => oneTerm.usedByShapeList.indexOf('edc:MeaningShape') !== -1).map((oneTerm) => oneTerm.term));
const exporter = makeMeaningExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixture.standardVersionBySourceKey, termCurieSet });
const goodLineList = exporter.hubLinesOf(fixture.hubRowList).lineList.concat(...fixture.meaningRowList.map((oneRow) => exporter.meaningLinesOf(oneRow).lineList));
const goodFilePath = path.join(scratchDirectoryPath, 'goodMeanings.nt');
fs.writeFileSync(goodFilePath, `${goodLineList.join('\n')}\n`);
const termMeaningIri = fixture.meaningRowList[0].stableId;
const wrongKindFilePath = path.join(scratchDirectoryPath, 'wrongKind.nt');
fs.writeFileSync(wrongKindFilePath, `${goodLineList.map((line) => line.replace(`<${termMeaningIri}> <${EDC}meaningKind> <${EDC}termMeaning> .`, `<${termMeaningIri}> <${EDC}meaningKind> <${EDC}valueMeaning> .`)).join('\n')}\n`);
const orphanElementIri = `${EDC}CEDS/14.0.0.0/ceds:P000033`;
const orphanFilePath = path.join(scratchDirectoryPath, 'orphanElement.nt');
fs.writeFileSync(orphanFilePath, `${goodLineList.join('\n')}\n<${orphanElementIri}> <${RDF_TYPE}> <${EDC}PropertyElement> .\n`);

const run = (modulePath, dataFilePathList, shapeCurieList, watchedFocusIriList) => {
	const ran = runPython(modulePath, [], JSON.stringify({ ontologyFilePath: spikeConfig.ontologyFilePath, shapesFilePath: spikeConfig.shapesFilePath, dataFilePathList, shapeCurieList, watchedFocusIriList: watchedFocusIriList || [] }));
	return ran.exitStatus === 0 ? JSON.parse(ran.stdoutText) : { error: ran.stderrText || `exit ${ran.exitStatus}` };
};

const checksOver = (modulePath) => {
	const good = run(modulePath, [goodFilePath], ['edc:MeaningShape']);
	const wrongKind = run(modulePath, [wrongKindFilePath], ['edc:MeaningShape'], [termMeaningIri]);
	const orphanMeaningOnly = run(modulePath, [orphanFilePath], ['edc:MeaningShape']);
	const orphanWithElement = run(modulePath, [orphanFilePath], ['edc:MeaningShape', 'edc:ElementShape'], [orphanElementIri]);
	const deactivated = run(modulePath, [goodFilePath], ['edc:HubShape']);
	if (!good.error) {
		harness.note(`fixture MeaningShape: ${good.tripleCount} triples, validate ${good.validateSeconds} s, peak ${good.peakMemoryMegabytes} MB, pySHACL ${good.pyshaclVersion}, rdflib ${good.rdflibVersion}, Python ${good.pythonVersion}`);
	}
	return [
		check('the fixture meanings conform to edc:MeaningShape', good.conforms === true && good.violationCount === 0, JSON.stringify(good).slice(0, 1500)),
		check('the pinned versions ran', good.pyshaclVersion === '0.40.2' && good.rdflibVersion === '7.6.0', JSON.stringify(good).slice(0, 300)),
		check('time and peak memory are measured', typeof good.validateSeconds === 'number' && good.peakMemoryMegabytes > 0, JSON.stringify(good).slice(0, 300)),
		check('a planted wrong kind is reported under edc:MeaningShape at that meaning', wrongKind.conforms === false && JSON.stringify((wrongKind.watchedFocusReport || {})[termMeaningIri]) === '["edc:MeaningShape"]', JSON.stringify(wrongKind).slice(0, 1500)),
		check('a shape not named is not run', orphanMeaningOnly.conforms === true, JSON.stringify(orphanMeaningOnly).slice(0, 1500)),
		check('a named shape is run: the orphan element is reported under edc:ElementShape', orphanWithElement.conforms === false && JSON.stringify((orphanWithElement.watchedFocusReport || {})[orphanElementIri]) === '["edc:ElementShape"]', JSON.stringify(orphanWithElement).slice(0, 1500)),
		check('a deactivated shape is refused by name', /edc:HubShape is sh:deactivated/.test(deactivated.error || ''), JSON.stringify(deactivated).slice(0, 500)),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'everyShapeRun', fromText: 'todoList = list(topShapeList) +', toText: 'todoList = list(shapesGraph.subjects(SH.targetClass, None)) +', expectRedLabel: 'a shape not named is not run' },
		{ twinName: 'deactivatedRun', fromText: 'if (topShape, SH.deactivated, Literal(True)) in shapesGraph:', toText: 'if False:', expectRedLabel: 'a deactivated shape is refused by name' },
		{ twinName: 'notAttributedToTop', fromText: 'for topShape in sorted(topByShape.get(sourceShape, {sourceShape}), key=str):', toText: 'for topShape in [sourceShape]:', expectRedLabel: 'a named shape is run: the orphan element is reported under edc:ElementShape' },
	],
});
harness.report();
