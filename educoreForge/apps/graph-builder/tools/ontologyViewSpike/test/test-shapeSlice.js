#!/usr/bin/env node
'use strict';

// test-shapeSlice.js — step 18: the view lines each Phase 1b shape runs on, and one planted fault per shape (Phase 1b).
//
// PROVES:
//   (a) each of the five shapes' slices, built from the fixtures, carries only what that shape reads: the denormalized-name
//       slice has the copied names, the property slots and the elements' labels, and no claim; the external-reference slice
//       types the UNCITED reference too (the shape targets every reference, not only cited ones)
//   (b) a shape with no row families named, or a family the shape reads but was not given, is refused by name
//   (c) all five shapes CONFORM on the clean fixture slices, and each planted fault (plantFaults.plantShapeFaultIn) is
//       reported at its planted node under the shape that should catch it
// RED TWINS: the external-reference slice reading claims only; the denormalized-name slice reading meanings only.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the Phase 1b shape slices, and a planted fault per shape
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
const { ontologyFilesOf, SPIKE_DIRECTORY_PATH, scratchDirectoryPath, runPython, runChecksWithTwins, check } = require('./testSupport');
// the Phase 1b shapes are checked against ontology 0.2 (a superset of 0.1's; JudgmentOneRelationShape is new in it)
const spikeConfig = ontologyFilesOf('0.2');
const { plantShapeFaultIn, SHAPE_FAULT_LIST } = require(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'plantFaults'));

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'shapeSlice.js');
const viewRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, spikeConfig.viewRulesFileName), 'utf8'));
const turtleFacts = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]).stdoutText);
const fixtureOf = (fileName) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', fileName), 'utf8'));
const meaningFixture = fixtureOf('meaningRows.json');
const claimFixture = fixtureOf('claimRows.json');
const elementFixture = fixtureOf('elementRows.json');
const graphClueFixture = fixtureOf('graphClueRows.json');
const standardVersionBySourceKey = Object.assign({}, meaningFixture.standardVersionBySourceKey, claimFixture.standardVersionBySourceKey);
const rowListByFamily = { meaning: meaningFixture.meaningRowList, claim: claimFixture.claimRowList, element: elementFixture.elementRowList, allElement: elementFixture.elementRowList, graphClue: graphClueFixture.graphClueRowList };
const SHAPE_LIST = SHAPE_FAULT_LIST.map((oneFault) => oneFault.expectedShape);
const EDC = 'https://w3id.org/EDUcore/';
let fileCounter = 0;

const shapeRunOf = (lineList, watchedFocusIriList, shapeCurieList) => {
	fileCounter += 1;
	const filePath = path.join(scratchDirectoryPath, `slice-${fileCounter}.nt`);
	fs.writeFileSync(filePath, `${lineList.join('\n')}\n`);
	const ran = runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'runShapes.py'), [], JSON.stringify({ ontologyFilePath: spikeConfig.ontologyFilePath, shapesFilePath: spikeConfig.shapesFilePath, dataFilePathList: [filePath], shapeCurieList, watchedFocusIriList }));
	return ran.exitStatus === 0 ? JSON.parse(ran.stdoutText) : { error: ran.stderrText };
};

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { sliceLinesOf } = require(modulePath);
	const sliceByShape = {};
	SHAPE_LIST.forEach((shapeCurie) => {
		sliceByShape[shapeCurie] = sliceLinesOf({ shapeCurie, viewRules, turtleFacts, standardVersionBySourceKey, rowListByFamily });
	});
	const lineListOf = (shapeCurie) => sliceByShape[shapeCurie].lineList || [];
	const nameText = lineListOf('edc:DenormalizedPropertyNameShape').join('\n');
	const referenceText = lineListOf('edc:ExternalReferenceShape').join('\n');
	const unknownShape = sliceLinesOf({ shapeCurie: 'edc:MeaningShape', viewRules, turtleFacts, standardVersionBySourceKey, rowListByFamily });
	const absentFamily = sliceLinesOf({ shapeCurie: 'edc:ExternalReferenceShape', viewRules, turtleFacts, standardVersionBySourceKey, rowListByFamily: { claim: [] } });
	const allRefusalList = SHAPE_LIST.reduce((soFar, shapeCurie) => soFar.concat(sliceByShape[shapeCurie].refusalList || [sliceByShape[shapeCurie].error]), []);

	// each shape runs on its own slice, as runSpike runs it (a union would let one slice's typed nodes be another's targets)
	const mergedRunOf = (runList) => runList.reduce((merged, oneRun) => ({
		violationCountByTopShape: Object.assign(merged.violationCountByTopShape, oneRun.violationCountByTopShape || { runError: 1 }),
		violatingFocusIriListByTopShape: Object.assign(merged.violatingFocusIriListByTopShape, oneRun.violatingFocusIriListByTopShape || {}),
		exampleListByTopShape: Object.assign(merged.exampleListByTopShape, oneRun.exampleListByTopShape || { runError: oneRun.error }),
		watchedFocusReport: Object.keys(oneRun.watchedFocusReport || {}).reduce((soFar, focusIri) => Object.assign(soFar, { [focusIri]: (soFar[focusIri] || []).concat(oneRun.watchedFocusReport[focusIri]) }), merged.watchedFocusReport),
	}), { violationCountByTopShape: {}, violatingFocusIriListByTopShape: {}, exampleListByTopShape: {}, watchedFocusReport: {} });
	const cleanRun = mergedRunOf(SHAPE_LIST.map((shapeCurie) => shapeRunOf(lineListOf(shapeCurie), [], [shapeCurie])));
	const { makeClaimExporter } = require(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'claimExporter'));
	const judgmentExporter = makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey, termCurieSet: new Set(['edc:reportsJudgment', 'edc:Judgment']) });
	const fannedJudgmentIri = judgmentExporter.claimLinesOf(claimFixture.claimRowList[1]).judgmentIri;
	const plantedList = [];
	const plantedRunList = [];
	const plantErrorList = [];
	SHAPE_LIST.forEach((shapeCurie) => {
		const planted = plantShapeFaultIn({ shapeCurie, lineList: lineListOf(shapeCurie) });
		if (planted.error) {
			plantErrorList.push(planted.error);
			return;
		}
		plantedList.push(planted.planted);
		plantedRunList.push(shapeRunOf(planted.lineList, [planted.planted.focusIri], [shapeCurie]));
	});
	const plantedRun = mergedRunOf(plantedRunList);
	const reportedList = plantedList.filter((one) => ((plantedRun.watchedFocusReport || {})[one.focusIri] || []).indexOf(one.expectedShape) !== -1);

	return [
		check('the denormalized-name slice has copied names, property slots and element labels, and no claim', /propertyName> "Birthdate"/.test(nameText) && /propertySlot>/.test(nameText) && /prefLabel> "Birthdate"/.test(nameText) && nameText.indexOf('/assertion/') === -1, nameText),
		check('the external-reference slice types the uncited reference too', referenceText.indexOf(`<${EDC}UseCase/1.1/usecase:ref/whole-standard> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${EDC}ExternalReferenceElement>`) !== -1, referenceText),
		check('the clue slice types each clue at its view-only address and carries its three texts', (lineListOf('edc:GraphClueShape').join('\n').match(/<urn:educore:view:graphClue\/usagePattern%3AwhereDoIStart> /g) || []).length === 4, lineListOf('edc:GraphClueShape').join('\n')),
		check('the element slice gives each element one role type and its standard version', /<https:\/\/w3id.org\/EDUcore\/CEDS\/14.0.0.0\/ceds:P000033> <https:\/\/w3id.org\/EDUcore\/elementOf> <urn:educore:view:standardVersion\/CEDS\/14.0.0.0> \./.test(lineListOf('edc:ElementShape').join('\n')) && (lineListOf('edc:ElementShape').join('\n').match(/ceds:P000033> <http:\/\/www.w3.org\/1999\/02\/22-rdf-syntax-ns#type>/g) || []).length === 1, lineListOf('edc:ElementShape').join('\n')),
		check('a shape with no row families named is refused by name', /no row families are named for "edc:MeaningShape"/.test(unknownShape.error || ''), JSON.stringify(unknownShape)),
		check('a family the shape reads but was not given is refused by name', /reads element rows and none were given/.test(absentFamily.error || ''), JSON.stringify(absentFamily)),
		check('the fixture slices refuse no row', allRefusalList.length === 0, JSON.stringify(allRefusalList)),
		check('every Phase 1b shape conforms on the clean fixture slices, but for the fixture\'s one fanned-out judgment', Object.entries(cleanRun.violationCountByTopShape || { none: 1 }).every(([shapeCurie, violationCount]) => violationCount === (shapeCurie === 'edc:JudgmentOneRelationShape' ? 1 : 0)), JSON.stringify(cleanRun.exampleListByTopShape || cleanRun.error)),
		check('JudgmentOneRelationShape reports the fixture\'s fanned-out judgment (rows 2 and 3: one judged pair, CLOSE and EXACT)', JSON.stringify((cleanRun.violatingFocusIriListByTopShape || {})['edc:JudgmentOneRelationShape']) === JSON.stringify([fannedJudgmentIri]), JSON.stringify([fannedJudgmentIri, cleanRun.violatingFocusIriListByTopShape])),
		check('a fault was planted for each Phase 1b shape', plantErrorList.length === 0 && plantedList.length === SHAPE_LIST.length, JSON.stringify(plantErrorList)),
		check('each planted fault is reported at its node under its own shape', reportedList.length === SHAPE_LIST.length, JSON.stringify({ planted: plantedList.map((one) => [one.faultName, one.focusIri]), report: plantedRun.watchedFocusReport || plantedRun.error })),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'elementsNotRead', fromText: "'edc:ElementShape': ['allElement'],", toText: "'edc:ElementShape': [],", expectRedLabel: 'the element slice gives each element one role type and its standard version' },
		{ twinName: 'cluesNotRead', fromText: "'edc:GraphClueShape': ['graphClue'],", toText: "'edc:GraphClueShape': [],", expectRedLabel: 'the clue slice types each clue at its view-only address and carries its three texts' },
		{ twinName: 'referencesFromClaimsOnly', fromText: "'edc:ExternalReferenceShape': ['claim', 'element'],", toText: "'edc:ExternalReferenceShape': ['claim'],", expectRedLabel: 'the external-reference slice types the uncited reference too' },
		{ twinName: 'namesWithoutElements', fromText: "'edc:DenormalizedPropertyNameShape': ['meaning', 'element'],", toText: "'edc:DenormalizedPropertyNameShape': ['meaning'],", expectRedLabel: 'every Phase 1b shape conforms on the clean fixture slices, but for the fixture\'s one fanned-out judgment' },
	],
});
harness.report();
