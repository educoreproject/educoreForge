#!/usr/bin/env node
'use strict';

// test-plantFaults.js — step 10: the five planted faults go into copies of view files exported from the fixtures, and pySHACL
// reports each, by name, under the shape that should catch it.
//
// PROVES:
//   (a) the clean copies conform to MeaningShape and to the three claim shapes
//   (b) all five faults are planted on five different nodes, and each is reported under its expected shape
//   (c) the originals are not changed (the faults go into copies)
//   (d) a fault reported only under another shape counts as MISSED
//   (e) a fault with no node to plant on is refused by name, never skipped
// RED TWINS: the wrong-kind fault planted as a no-op; any reporting shape accepted; a missing node silently skipped.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: five planted faults, each reported under its shape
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
const { makeClaimExporter } = require(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'claimExporter'));

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'plantFaults.js');
const CLAIM_SHAPE_LIST = ['edc:AssertionShape', 'edc:BridgeShape', 'edc:JudgmentShape'];
const viewRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const turtleFacts = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]).stdoutText);
const meaningFixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'meaningRows.json'), 'utf8'));
const claimFixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'claimRows.json'), 'utf8'));
const termSetFor = (shapeCurieList) => new Set(turtleFacts.termList.filter((oneTerm) => shapeCurieList.some((shapeCurie) => oneTerm.usedByShapeList.indexOf(shapeCurie) !== -1)).map((oneTerm) => oneTerm.term));
const meaningExporter = makeMeaningExporter({ viewRules, turtleFacts, standardVersionBySourceKey: meaningFixture.standardVersionBySourceKey, termCurieSet: termSetFor(['edc:MeaningShape']) });
const claimExporter = makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey: claimFixture.standardVersionBySourceKey, termCurieSet: termSetFor(CLAIM_SHAPE_LIST) });
const meaningLineList = meaningExporter.hubLinesOf(meaningFixture.hubRowList).lineList.concat(...meaningFixture.meaningRowList.map((oneRow) => meaningExporter.meaningLinesOf(oneRow).lineList));
const claimLineList = [].concat(...claimFixture.claimRowList.map((oneRow) => claimExporter.claimLinesOf(oneRow).lineList));
const originalText = JSON.stringify([meaningLineList, claimLineList]);
let runCounter = 0;

const shapeRunOf = (lineList, shapeCurieList, watchedFocusIriList) => {
	runCounter += 1;
	const filePath = path.join(scratchDirectoryPath, `plant-${runCounter}.nt`);
	fs.writeFileSync(filePath, `${lineList.join('\n')}\n`);
	const ran = runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'runShapes.py'), [], JSON.stringify({ ontologyFilePath: spikeConfig.ontologyFilePath, shapesFilePath: spikeConfig.shapesFilePath, dataFilePathList: [filePath], shapeCurieList, watchedFocusIriList }));
	return ran.exitStatus === 0 ? JSON.parse(ran.stdoutText) : { error: ran.stderrText };
};
const cleanMeaning = shapeRunOf(meaningLineList, ['edc:MeaningShape'], []);
const cleanClaim = shapeRunOf(claimLineList, CLAIM_SHAPE_LIST, []);

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { plantFaultsIn, plantedVerdictOf, plantShapeFaultIn } = require(modulePath);
	const TIER_MEMBER_TEXT_LIST = ['specAuthoritative', 'embeddingInferred', 'structural', 'userAsserted', 'invalidDebug'].map((localName) => `<https://w3id.org/EDUcore/${localName}>`);
	const tierPlanted = plantShapeFaultIn({ shapeCurie: 'edc:ProvenanceTierShape', lineList: ['<urn:a> <https://w3id.org/EDUcore/provenanceTier> <https://w3id.org/EDUcore/structural> .'] });
	const tierObjectText = tierPlanted.lineList ? tierPlanted.lineList[0].split(' ')[2] : '';
	const unknownShapePlant = plantShapeFaultIn({ shapeCurie: 'edc:MeaningShape', lineList: [] });
	const nothingToPlant = plantShapeFaultIn({ shapeCurie: 'edc:CitationSubjectShape', lineList: [] });
	const planted = plantFaultsIn({ meaningLineList, claimLineList });
	if (planted.error) {
		return [check('the five faults plant', false, planted.error)];
	}
	const watchedFocusIriList = planted.plantedList.map((one) => one.focusIri);
	const meaningReport = shapeRunOf(planted.meaningLineList, ['edc:MeaningShape'], watchedFocusIriList);
	const claimReport = shapeRunOf(planted.claimLineList, CLAIM_SHAPE_LIST, watchedFocusIriList);
	const watchedFocusReport = {};
	watchedFocusIriList.forEach((focusIri) => {
		watchedFocusReport[focusIri] = (meaningReport.watchedFocusReport[focusIri] || []).concat(claimReport.watchedFocusReport[focusIri] || []);
	});
	const verdict = plantedVerdictOf({ plantedList: planted.plantedList, watchedFocusReport });
	harness.note(verdict.lineList.join('\n'));
	const wrongShapeVerdict = plantedVerdictOf({ plantedList: planted.plantedList.slice(3, 4), watchedFocusReport: { [planted.plantedList[3].focusIri]: ['edc:AssertionShape'] } });
	const noDeclarer = plantFaultsIn({ meaningLineList, claimLineList: claimLineList.filter((lineText) => lineText.indexOf('/declaredIn>') === -1) });
	return [
		check('the planted tier is none of the five', tierObjectText !== '' && TIER_MEMBER_TEXT_LIST.indexOf(tierObjectText) === -1 && tierPlanted.planted.focusIri === 'urn:a', JSON.stringify(tierPlanted)),
		check('a shape with no planted fault, or no node to plant on, is refused by name', /no planted fault for shape "edc:MeaningShape"/.test(unknownShapePlant.error || '') && /no node to plant 'a citation leaving a property'/.test(nothingToPlant.error || ''), JSON.stringify([unknownShapePlant, nothingToPlant])),
		check('the clean copies conform to MeaningShape and the three claim shapes', cleanMeaning.conforms === true && cleanClaim.conforms === true, JSON.stringify([cleanMeaning.exampleListByTopShape, cleanClaim.exampleListByTopShape])),
		check('five faults planted on five different nodes', planted.plantedList.length === 5 && new Set(watchedFocusIriList).size === 5, JSON.stringify(planted.plantedList)),
		check('every planted fault is reported under its shape', verdict.plantedCount === 5 && verdict.reportedCount === 5, verdict.lineList.join('\n')),
		check('the originals are unchanged', JSON.stringify([meaningLineList, claimLineList]) === originalText, 'an original line list was changed'),
		check('a fault reported only under another shape is MISSED', wrongShapeVerdict.reportedCount === 0, wrongShapeVerdict.lineList.join('\n')),
		check('a fault with no node to plant on is refused by name', /no node to plant 'a claim with no one standing behind it'/.test(noDeclarer.error || ''), JSON.stringify(noDeclarer).slice(0, 300)),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'plantedTierIsAMember', fromText: '<${EDC}plantedUnknownTier>', toText: '<${EDC}structural>', expectRedLabel: 'the planted tier is none of the five' },
		{ twinName: 'wrongKindNoOp', fromText: 'meaningCopy[lineIndex] = `<${subjectIri}> <${EDC}meaningKind> <${EDC}valueMeaning> .`;', toText: 'meaningCopy[lineIndex] = `<${subjectIri}> <${EDC}meaningKind> <${EDC}termMeaning> .`;', expectRedLabel: 'every planted fault is reported under its shape' },
		{ twinName: 'anyShapeAccepted', fromText: 'const reported = reportedShapeList.indexOf(onePlanted.expectedShape) !== -1;', toText: 'const reported = reportedShapeList.length > 0;', expectRedLabel: 'a fault reported only under another shape is MISSED' },
		{ twinName: 'missingNodeSkipped', fromText: 'if (focusIri === undefined) {', toText: 'if (false) {', expectRedLabel: 'a fault with no node to plant on is refused by name' },
	],
});
harness.report();
