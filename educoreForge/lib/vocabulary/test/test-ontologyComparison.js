#!/usr/bin/env node
'use strict';

// test-ontologyComparison.js — the registry compared with the Turtle (educoreOntologyForge Phase 7, 2026-12-12; brief
// BRIEF-phase7-registryComparison.md, JOCULAR_EASEL's rulings via NIMBLE_MANTEL). lib/vocabulary/tools/compareWithOntology.js
// compares five fixed lists of vocabulary.js with the ontology's Turtle by skos:notation, in both directions, and refuses
// every disagreement by name unless ontologyComparisonAllowances.json allows it with its reason. Each refusal below is seen
// happening on a planted fault: a changed notation (a fixture copy of the Turtle), a removed allowance, a stale allowance,
// a malformed allowance, an unreadable or empty Turtle. Pure but for temp files and the CLI runs; no Docker, no store.
//
// Run: node lib/vocabulary/test/test-ontologyComparison.js

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- compareWithOntology: the five lists against the Turtle, the allowances, the planted faults, the CLI
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 at least one failed.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();
const harness = require('../../../test/testLib/harness')(moduleName);

const TOOL_FILE_PATH = path.join(__dirname, '..', 'tools', 'compareWithOntology.js');
const REAL_TURTLE_FILE_PATH = path.join(__dirname, '..', '..', '..', 'forges', 'educoredmeontology', 'assets', 'standardSourceData', '02', 'educoreOntology.ttl');
const PLANTED_FIXTURE_FILE_PATH = path.join(__dirname, 'fixtures', 'ontologyComparison', 'educoreOntology-plantedNotation.ttl');
const PLANTED_NOTATION_LINE = '    skos:prefLabel "user-asserted"@en ; skos:notation "user-assertion" .';
const compareWithOntology = require(TOOL_FILE_PATH);

const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'ontologyComparison-'));
const writeScratchFile = (fileName, fileText) => {
	const filePath = path.join(scratchDirPath, fileName);
	fs.writeFileSync(filePath, fileText, 'utf8');
	return filePath;
};
const realAllowanceFile = () => JSON.parse(fs.readFileSync(compareWithOntology.DEFAULT_ALLOWANCE_FILE_PATH, 'utf8'));
const allowanceFileWith = (fileName, allowanceListEditor) => {
	const allowanceFile = realAllowanceFile();
	allowanceFile.allowanceList = allowanceListEditor(allowanceFile.allowanceList);
	return writeScratchFile(fileName, JSON.stringify(allowanceFile, null, '\t'));
};
const listReportOf = (comparisonReport, comparedListName) => comparisonReport.comparedListReportList.find((oneReport) => oneReport.comparedListName === comparedListName) || { disagreementList: [], leftOutList: [] };
const disagreementTextListOf = (listReport) => listReport.disagreementList.map((oneDisagreement) => `${oneDisagreement.value}|${oneDisagreement.direction}|${oneDisagreement.verdict}`).sort();
const DIRECTION = compareWithOntology.DISAGREEMENT_DIRECTION || {};

const taskList = new taskListPlus();

// ---------------------------------------------------------------------
// 1. the real snapshot, the real allowances
// ---------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('the real snapshot (02, ontology 0.4) against the real allowance file');
	harness.ok('the tool exports compareWithOntology', typeof compareWithOntology.compareWithOntology === 'function');
	if (typeof compareWithOntology.compareWithOntology !== 'function') {
		next('', args);
		return;
	}
	harness.equal('the default Turtle is the snapshot parserDescriptor.ini pins', compareWithOntology.defaultTurtleFilePathOf().turtleFilePath, REAL_TURTLE_FILE_PATH);
	compareWithOntology.compareWithOntology({}, (compareError, comparisonReport) => {
		harness.equal('the real comparison is not refused outright', compareError, '');
		if (compareError) {
			next('', args);
			return;
		}
		harness.equal('the version read is the snapshot\'s owl:versionInfo', comparisonReport.versionInfo, '0.4 draft');
		harness.equal('the five lists are compared, in the declared order', comparisonReport.comparedListReportList.map((oneReport) => oneReport.comparedListName).join(','), 'meaningKinds,relationEdgeTypes,provenanceTiers,standardKinds,roleValues');
		harness.equal('the counts on each side', comparisonReport.comparedListReportList.map((oneReport) => `${oneReport.comparedListName} ${oneReport.codeValueList.length}/${oneReport.notationList.length}`).join('; '), 'meaningKinds 2/3; relationEdgeTypes 7/6; provenanceTiers 5/5; standardKinds 4/3; roleValues 24/22');

		harness.equal("meaningKinds: 'term' is in the Turtle only, ALLOWED (ruling 2)", disagreementTextListOf(listReportOf(comparisonReport, 'meaningKinds')).join(','), `term|${DIRECTION.NOTATION_WITHOUT_CODE_VALUE}|allowed`);
		harness.equal("standardKinds: 'classificationTaxonomy' is in the code only, ALLOWED (ruling 2)", disagreementTextListOf(listReportOf(comparisonReport, 'standardKinds')).join(','), `classificationTaxonomy|${DIRECTION.CODE_VALUE_WITHOUT_NOTATION}|allowed`);
		harness.ok('an allowed disagreement carries its reason', listReportOf(comparisonReport, 'standardKinds').disagreementList.every((oneDisagreement) => typeof oneDisagreement.reason === 'string' && oneDisagreement.reason.length > 20));
		harness.equal('provenanceTiers agree', disagreementTextListOf(listReportOf(comparisonReport, 'provenanceTiers')).join(','), '');
		harness.equal("relationEdgeTypes: DECLARED_CORRESPONDENCE (read from EDGE_TYPES) is in the code only, ALLOWED (JOCULAR_EASEL ruling 1)", disagreementTextListOf(listReportOf(comparisonReport, 'relationEdgeTypes')).join(','), `DECLARED_CORRESPONDENCE|${DIRECTION.CODE_VALUE_WITHOUT_NOTATION}|allowed`);
		const relationLeftOutText = listReportOf(comparisonReport, 'relationEdgeTypes').leftOutList.map((oneLeftOut) => `${oneLeftOut.side}:${oneLeftOut.value}`).sort().join(',');
		harness.equal('relationEdgeTypes LISTS what the pairing leaves out (no silent omission)', relationLeftOutText, 'turtle:edc:alsoAcceptable,turtle:edc:bestMatch,turtle:edc:cites,turtle:edc:revisedAs,turtle:https://w3id.org/EDUcore/asDeclared');
		harness.ok("the four CURIE notations are left out because 'notation is not an edge type'", listReportOf(comparisonReport, 'relationEdgeTypes').leftOutList.filter((oneLeftOut) => /^edc:/.test(oneLeftOut.value)).every((oneLeftOut) => oneLeftOut.reason === 'notation is not an edge type'));
		harness.ok('every left-out item says why', listReportOf(comparisonReport, 'relationEdgeTypes').leftOutList.every((oneLeftOut) => typeof oneLeftOut.reason === 'string' && oneLeftOut.reason.length > 10));
		harness.equal('standardKinds lists the member with no notation as left out', listReportOf(comparisonReport, 'standardKinds').leftOutList.map((oneLeftOut) => `${oneLeftOut.side}:${oneLeftOut.value}`).join(','), 'turtle:https://w3id.org/EDUcore/classificationTaxonomy');
		harness.equal('roleValues: DmeEmbedText and DmeStandardRoot are in the code only, ALLOWED (JOCULAR_EASEL ruling 3)', disagreementTextListOf(listReportOf(comparisonReport, 'roleValues')).join(','), `DmeEmbedText|${DIRECTION.CODE_VALUE_WITHOUT_NOTATION}|allowed,DmeStandardRoot|${DIRECTION.CODE_VALUE_WITHOUT_NOTATION}|allowed`);
		harness.ok('roleValues says the Turtle has no role scheme (JOCULAR_EASEL ruling 2)', /no role scheme/.test(listReportOf(comparisonReport, 'roleValues').pairingNote || ''));
		harness.ok("every allowed disagreement carries 'due: ontology 0.5'", comparisonReport.comparedListReportList.every((oneList) => oneList.disagreementList.every((oneDisagreement) => oneDisagreement.due === 'ontology 0.5')));
		harness.equal('no allowance is stale', comparisonReport.staleAllowanceList.length, 0);
		harness.equal('the real snapshot is refused nothing', comparisonReport.refusalTextList.length, 0);
		next('', { ...args, realComparisonReport: comparisonReport });
	});
});

// ---------------------------------------------------------------------
// 2. the planted disagreement: a notation changed in a fixture copy of the Turtle
// ---------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('a changed notation in a fixture copy of the Turtle is refused by name');
	const realLineSet = new Set(fs.readFileSync(REAL_TURTLE_FILE_PATH, 'utf8').split('\n'));
	const fixtureLineList = fs.readFileSync(PLANTED_FIXTURE_FILE_PATH, 'utf8').split('\n');
	const foreignLineList = fixtureLineList.filter((oneLine) => oneLine.trim() !== '' && !oneLine.startsWith('#') && !realLineSet.has(oneLine));
	harness.equal('the fixture differs from the real snapshot by the planted line and the shortened header only', JSON.stringify(foreignLineList), JSON.stringify(['    owl:versionInfo "0.4 draft" .', PLANTED_NOTATION_LINE]));
	if (typeof compareWithOntology.compareWithOntology !== 'function') {
		next('', args);
		return;
	}
	compareWithOntology.compareWithOntology({ turtleFilePath: PLANTED_FIXTURE_FILE_PATH }, (compareError, comparisonReport) => {
		harness.equal('the fixture comparison runs', compareError, '');
		if (compareError) {
			next('', args);
			return;
		}
		harness.equal('provenanceTiers: both sides of the change are refused', disagreementTextListOf(listReportOf(comparisonReport, 'provenanceTiers')).join(','), `user-asserted|${DIRECTION.CODE_VALUE_WITHOUT_NOTATION}|refused,user-assertion|${DIRECTION.NOTATION_WITHOUT_CODE_VALUE}|refused`);
		harness.ok("the refusal names the list and the planted value 'user-assertion'", comparisonReport.refusalTextList.some((oneText) => oneText.indexOf('[provenanceTiers]') !== -1 && oneText.indexOf("'user-assertion'") !== -1));
		harness.ok('the two directions are named differently', comparisonReport.refusalTextList.some((oneText) => oneText.indexOf(DIRECTION.CODE_VALUE_WITHOUT_NOTATION) !== -1) && comparisonReport.refusalTextList.some((oneText) => oneText.indexOf(DIRECTION.NOTATION_WITHOUT_CODE_VALUE) !== -1));
		const otherListText = (oneReport) => oneReport.comparedListReportList.filter((oneList) => oneList.comparedListName !== 'provenanceTiers').map((oneList) => `${oneList.comparedListName}:${disagreementTextListOf(oneList).join(',')}`).join(';');
		if (args.realComparisonReport) {
			harness.equal('every other list reads exactly as the real snapshot does', otherListText(comparisonReport), otherListText(args.realComparisonReport));
		}
		next('', args);
	});
});

// ---------------------------------------------------------------------
// 3. the allowance file: a removed allowance, a stale one, malformed ones
// ---------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('the allowance file');
	if (typeof compareWithOntology.compareWithOntology !== 'function') {
		next('', args);
		return;
	}
	const allowanceFile = realAllowanceFile();
	harness.equal('the real file allows exactly the five ruled disagreements', allowanceFile.allowanceList.map((oneAllowance) => `${oneAllowance.comparedListName}:${oneAllowance.value}`).sort().join(','), 'meaningKinds:term,relationEdgeTypes:DECLARED_CORRESPONDENCE,roleValues:DmeEmbedText,roleValues:DmeStandardRoot,standardKinds:classificationTaxonomy');
	const removedFilePath = allowanceFileWith('removedAllowance.json', (allowanceList) => allowanceList.filter((oneAllowance) => oneAllowance.comparedListName !== 'standardKinds'));
	compareWithOntology.compareWithOntology({ allowanceFilePath: removedFilePath }, (removedError, removedReport) => {
		harness.equal('with one allowance removed the comparison still runs', removedError, '');
		harness.ok("REMOVED ALLOWANCE: 'classificationTaxonomy' is now refused, naming standardKinds", removedReport !== undefined && removedReport.refusalTextList.some((oneText) => oneText.indexOf('[standardKinds]') !== -1 && oneText.indexOf("'classificationTaxonomy'") !== -1));

		const staleFilePath = allowanceFileWith('staleAllowance.json', (allowanceList) => allowanceList.concat([{ comparedListName: 'provenanceTiers', value: 'structural', direction: DIRECTION.CODE_VALUE_WITHOUT_NOTATION, reason: 'a planted stale allowance: nothing disagrees here', due: 'ontology 0.5', ruledBy: 'the test' }]));
		compareWithOntology.compareWithOntology({ allowanceFilePath: staleFilePath }, (staleError, staleReport) => {
			harness.equal('with a stale allowance the comparison still runs', staleError, '');
			harness.equal('STALE ALLOWANCE: one is listed', staleReport === undefined ? -1 : staleReport.staleAllowanceList.length, 1);
			harness.ok("the stale allowance is refused by name ('structural', provenanceTiers)", staleReport !== undefined && staleReport.refusalTextList.some((oneText) => /stale allowance/.test(oneText) && oneText.indexOf('[provenanceTiers]') !== -1 && oneText.indexOf("'structural'") !== -1));

			const malformedCaseList = [
				{ caseName: 'an allowance with no reason', fileName: 'noReason.json', editor: (allowanceList) => allowanceList.map((oneAllowance, allowanceIndex) => (allowanceIndex === 0 ? { ...oneAllowance, reason: '' } : oneAllowance)), refusalRe: /reason/ },
				{ caseName: "an allowance with no 'due'", fileName: 'noDue.json', editor: (allowanceList) => allowanceList.map((oneAllowance, allowanceIndex) => { if (allowanceIndex !== 1) { return oneAllowance; } const { due, ...withoutDue } = oneAllowance; return withoutDue; }), refusalRe: /due/ },
				{ caseName: "an allowance whose 'due' is not an ontology version", fileName: 'badDue.json', editor: (allowanceList) => allowanceList.map((oneAllowance, allowanceIndex) => (allowanceIndex === 2 ? { ...oneAllowance, due: 'someday' } : oneAllowance)), refusalRe: /someday/ },
				{ caseName: 'an allowance for an unknown list', fileName: 'unknownList.json', editor: (allowanceList) => allowanceList.concat([{ ...allowanceList[0], comparedListName: 'meaningKindz' }]), refusalRe: /meaningKindz/ },
				{ caseName: 'an allowance with an unknown direction', fileName: 'unknownDirection.json', editor: (allowanceList) => allowanceList.concat([{ ...allowanceList[0], direction: 'sideways' }]), refusalRe: /sideways/ },
				{ caseName: 'the same allowance twice', fileName: 'twice.json', editor: (allowanceList) => allowanceList.concat([allowanceList[0]]), refusalRe: /twice/ },
			];
			const runMalformedCase = (caseIndex) => {
				if (caseIndex === malformedCaseList.length) {
					compareWithOntology.compareWithOntology({ allowanceFilePath: path.join(scratchDirPath, 'absent.json') }, (absentError) => {
						harness.match('an absent allowance file is refused by name', absentError, /absent\.json/);
						next('', args);
					});
					return;
				}
				const oneCase = malformedCaseList[caseIndex];
				compareWithOntology.compareWithOntology({ allowanceFilePath: allowanceFileWith(oneCase.fileName, oneCase.editor) }, (malformedError) => {
					harness.match(`${oneCase.caseName} is refused by name`, malformedError, oneCase.refusalRe);
					runMalformedCase(caseIndex + 1);
				});
			};
			runMalformedCase(0);
		});
	});
});

// ---------------------------------------------------------------------
// 4. a Turtle the tool cannot compare: refused by name, never an empty side
// ---------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('a Turtle that cannot be compared is refused, never read as empty');
	if (typeof compareWithOntology.compareWithOntology !== 'function') {
		next('', args);
		return;
	}
	const headerOnlyText = ['@prefix owl: <http://www.w3.org/2002/07/owl#> .', '<https://w3id.org/EDUcore/ontologies/dme> a owl:Ontology ; owl:versionInfo "9.9 test" .', ''].join('\n');
	const noVersionText = fs.readFileSync(PLANTED_FIXTURE_FILE_PATH, 'utf8').replace('    owl:versionInfo "0.4 draft" .', '    owl:versionIRI <https://w3id.org/EDUcore/ontologies/dme/0.4> .').replace('    owl:versionIRI <https://w3id.org/EDUcore/ontologies/dme/0.4> ;\n', '');
	compareWithOntology.compareWithOntology({ turtleFilePath: path.join(scratchDirPath, 'noSuch.ttl') }, (absentError) => {
		harness.match('an absent Turtle file is refused, naming the path', absentError, /noSuch\.ttl/);
		compareWithOntology.compareWithOntology({ turtleFilePath: writeScratchFile('headerOnly.ttl', headerOnlyText) }, (emptyError) => {
			harness.match('a Turtle with no member of a compared scheme is refused, naming the list and the scheme', emptyError, /meaningKinds.*MeaningKindScheme/);
			compareWithOntology.compareWithOntology({ turtleFilePath: writeScratchFile('broken.ttl', 'this is not turtle') }, (brokenError) => {
				harness.match('text the shared reader refuses is refused, quoting the reader', brokenError, /turtle-reader|REFUSED/);
				compareWithOntology.compareWithOntology({ turtleFilePath: writeScratchFile('noVersion.ttl', noVersionText) }, (noVersionError) => {
					harness.match('a Turtle stating no owl:versionInfo is refused', noVersionError, /versionInfo/);
					next('', args);
				});
			});
		});
	});
});

// ---------------------------------------------------------------------
// 5. by hand: the CLI
// ---------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('the command line');
	const runTool = (argList) => spawnSync(process.execPath, [TOOL_FILE_PATH].concat(argList), { encoding: 'utf8' });
	const helpRun = runTool(['-help']);
	harness.equal('-help exits 0', helpRun.status, 0);
	harness.ok('-help prints the man page sections', ['NAME', 'SYNOPSIS', 'DESCRIPTION', 'OPTIONS', 'EXAMPLES', 'EXIT STATUS', 'FILES'].every((oneHeading) => new RegExp(`^${oneHeading}$`, 'm').test(helpRun.stdout)), helpRun.stdout.slice(0, 200));
	const realRun = runTool([]);
	const expectedRealStatus = args.realComparisonReport === undefined ? 'unknown' : args.realComparisonReport.refusalTextList.length > 0 ? 1 : 0;
	harness.equal('the real run exits 1 on any refusal and 0 on none', realRun.status, expectedRealStatus);
	harness.ok('the real run prints every list with its counts', ['meaningKinds', 'relationEdgeTypes', 'provenanceTiers', 'standardKinds', 'roleValues'].every((oneName) => new RegExp(`${oneName}.*code \\d+.*Turtle \\d+`).test(realRun.stdout)), realRun.stdout.slice(0, 300));
	harness.ok('the real run prints the version read and each allowance with its reason and due', /0\.4 draft/.test(realRun.stdout) && (realRun.stdout.match(/allowed: .*due: ontology 0\.5/g) || []).length === 5, realRun.stdout.slice(0, 400));
	const fixtureRun = runTool([`--turtleFilePath=${PLANTED_FIXTURE_FILE_PATH}`]);
	harness.equal('the planted fixture exits 1', fixtureRun.status, 1);
	harness.ok("the planted fixture's report names 'user-assertion'", /REFUSED.*\[provenanceTiers\].*'user-assertion'/.test(fixtureRun.stdout), fixtureRun.stdout.slice(-400));
	const absentRun = runTool([`--turtleFilePath=${path.join(scratchDirPath, 'noSuch.ttl')}`]);
	harness.equal('an absent Turtle exits 1', absentRun.status, 1);
	const unknownRun = runTool(['-bogusSwitch']);
	harness.equal('an unknown switch exits 2', unknownRun.status, 2);
	harness.ok('an unknown switch prints the problem and a synopsis, not the whole page', /bogusSwitch/.test(unknownRun.stdout + unknownRun.stderr) && /SYNOPSIS|-help/.test(unknownRun.stdout + unknownRun.stderr) && !/^DESCRIPTION$/m.test(unknownRun.stdout + unknownRun.stderr));
	next('', args);
});

// ---------------------------------------------------------------------
// 6. contract: explicit control flow in the tool
// ---------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('the tool keeps the house control flow');
	const toolText = fs.readFileSync(TOOL_FILE_PATH, 'utf8');
	harness.ok('no async/await and no try/catch in the tool', !/\basync\b|\bawait\b|\btry\s*\{/.test(toolText));
	harness.ok('the tool reads the Turtle through the shared reader, never a copy', /lib', 'turtle-reader', 'turtle-reader'|turtle-reader\/turtle-reader/.test(toolText));
	next('', args);
});

pipeRunner(taskList.getList(), {}, (pipelineError) => {
	if (pipelineError) {
		harness.ok('the suite pipeline ran to its end', false, String(pipelineError));
	}
	harness.report();
});
