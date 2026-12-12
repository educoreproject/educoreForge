#!/usr/bin/env node
'use strict';

// test-graphViewRules.js — step 2: the view rule (graphViewRules.json) has a row for EVERY term the active shapes use (the
// list derived by turtleFacts.py, not by eye); each row says what the Turtle supplies and what it lacks; and every annotation
// a row claims to read from the Turtle is really there, with that value.
//
// PROVES:
//   (a) the real rule is well-formed and covers all 71 terms of the real 0.1 shapes
//   (b) every supplied annotation agrees with the Turtle (read back through turtleFacts)
//   (c) a rule with one row removed is caught (the term is named); a row claiming a wrong annotation value is caught;
//       a missing-from-Turtle entry with no specific fact or proposal is refused; an unknown carrierKind is refused
//   (d) summary: rows, read-from-Turtle, not-in-the-Turtle-yet (recorded for the report)
// RED TWINS: coverage that never reports; agreement that never compares; refusal that accepts a vague entry.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the view rule covers every active-shape term and agrees with the Turtle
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
const { spikeConfig, ontologyFilesOf, SPIKE_DIRECTORY_PATH, runPython, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'viewRules.js');
const realRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const factsRun = runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]);
const turtleFacts = JSON.parse(factsRun.stdoutText);
// ontology 0.2 and its own view rule file
const ontology02 = ontologyFilesOf('0.2');
const rules02 = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, ontology02.viewRulesFileName), 'utf8'));
const turtleFacts02 = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [ontology02.ontologyFilePath, ontology02.shapesFilePath]).stdoutText);
const cloneOf = (anything) => JSON.parse(JSON.stringify(anything));

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const viewRules = require(modulePath);
	const withoutInHub = cloneOf(realRules);
	withoutInHub.ruleList = withoutInHub.ruleList.filter((oneRow) => oneRow.term !== 'edc:inHub');
	const wrongEdgeType = cloneOf(realRules);
	wrongEdgeType.ruleList.find((oneRow) => oneRow.term === 'edc:inHub').turtleSuppliesList[0].annotationValue = 'IN_HUBB';
	const vagueEntry = cloneOf(realRules);
	vagueEntry.ruleList.find((oneRow) => oneRow.term === 'edc:inHub').missingFromTurtleList[0] = { fact: 'direction', proposedAnnotation: 'tbd' };
	const wrongTemplate = cloneOf(rules02);
	wrongTemplate.ruleList.find((oneRow) => oneRow.term === 'edc:Hub').turtleSuppliesList.find((oneSupplied) => oneSupplied.annotation === 'edc:viewAddressTemplate').annotationValue = 'urn:educore:view:hubb/{hubName}/{version}';
	const withoutFurtherList = cloneOf(rules02);
	delete withoutFurtherList.furtherShapeList;
	const PHASE_ONE_SHAPE_LIST = ['edc:MeaningShape', 'edc:AssertionShape', 'edc:BridgeShape', 'edc:JudgmentShape', 'edc:MeaningIdentityShape'];
	const unknownCarrier = cloneOf(realRules);
	unknownCarrier.ruleList[0].carrier.carrierKind = 'guess';
	const realCoverage = viewRules.coverageOf(realRules, turtleFacts);
	const realDisagreementList = viewRules.turtleDisagreementListOf(realRules, turtleFacts);
	const summary = viewRules.summaryOf(realRules);
	harness.note(`view rule: ${summary.rowCount} rows, ${summary.readFromTurtleCount} read from the Turtle, ${summary.notInTurtleCount} not in the Turtle yet`);
	return [
		check('the real rule is well-formed', viewRules.rulesRefusalFor(realRules) === '', viewRules.rulesRefusalFor(realRules)),
		check('every term of the active shapes has a row', realCoverage.termWithNoRowList.length === 0, `no row: ${realCoverage.termWithNoRowList.join(', ')}`),
		check('every annotation the rule reads from the Turtle is there, with that value', realDisagreementList.length === 0, realDisagreementList.join('\n')),
		check('0.2: every term of its 13 active shapes has a row', turtleFacts02.activeShapeList.length === 13 && viewRules.coverageOf(rules02, turtleFacts02).termWithNoRowList.length === 0, JSON.stringify(viewRules.coverageOf(rules02, turtleFacts02).termWithNoRowList)),
		check('0.2 against the 0.1 rows: the agreement check names exactly the three corrections (StandardLayer, assertionId, judgedSubjectStableId)', JSON.stringify(viewRules.turtleDisagreementListOf(realRules, turtleFacts02).map((text) => text.split(': ')[0]).sort()) === JSON.stringify(['edc:Assertion', 'edc:Judgment', 'edc:StandardLayer', 'edc:reportsJudgment']) && viewRules.turtleDisagreementListOf(realRules, turtleFacts02).filter((text) => /judgedSubjectStableId/.test(text)).length === 2, viewRules.turtleDisagreementListOf(realRules, turtleFacts02).join('\n')),
		check('0.2 rows against 0.2: every annotation they read is there, with that value', viewRules.turtleDisagreementListOf(rules02, turtleFacts02).length === 0 && viewRules.rulesRefusalFor(rules02) === '', viewRules.turtleDisagreementListOf(rules02, turtleFacts02).join('\n') + viewRules.rulesRefusalFor(rules02)),
		check('0.2 rows: 69 of 75 read from the Turtle; the six that are not name what 0.2 does not carry', viewRules.summaryOf(rules02).readFromTurtleCount === 69 && viewRules.summaryOf(rules02).rowCount === 75 && rules02.ruleList.filter((oneRow) => oneRow.missingFromTurtleList.length > 0).every((oneRow) => oneRow.missingFromTurtleList.every((oneMissing) => /carried/.test(oneMissing.in02 || ''))), JSON.stringify(viewRules.summaryOf(rules02))),
		check('0.2: a row claiming a wrong value of an annotation with no field of its own is caught', viewRules.turtleDisagreementListOf(wrongTemplate, turtleFacts02).some((text) => /hubb/.test(text)), 'not caught'),
		check('0.2: Phase 1 shapes plus the rule\'s furtherShapeList are exactly 0.2\'s 13 active shapes', JSON.stringify(PHASE_ONE_SHAPE_LIST.concat(rules02.furtherShapeList).sort()) === JSON.stringify(turtleFacts02.activeShapeList.slice().sort()), JSON.stringify(rules02.furtherShapeList)),
		check('a rule file with no furtherShapeList is refused by name', /needs furtherShapeList/.test(viewRules.rulesRefusalFor(withoutFurtherList)), viewRules.rulesRefusalFor(withoutFurtherList)),
		check('a rule missing the edc:inHub row is caught, naming edc:inHub', JSON.stringify(viewRules.coverageOf(withoutInHub, turtleFacts).termWithNoRowList) === '["edc:inHub"]', JSON.stringify(viewRules.coverageOf(withoutInHub, turtleFacts))),
		check('a row claiming a wrong edge type is caught', viewRules.turtleDisagreementListOf(wrongEdgeType, turtleFacts).some((text) => /IN_HUBB/.test(text)), 'not caught'),
		check('a vague missing-from-Turtle entry is refused', /without a specific fact/.test(viewRules.rulesRefusalFor(vagueEntry)), viewRules.rulesRefusalFor(vagueEntry)),
		check('an unknown carrierKind is refused', /carrierKind "guess"/.test(viewRules.rulesRefusalFor(unknownCarrier)), viewRules.rulesRefusalFor(unknownCarrier)),
		check('summary counts add up', summary.readFromTurtleCount + summary.notInTurtleCount === summary.rowCount && summary.rowCount >= 71, JSON.stringify(summary)),
		check('the fixed-list rule finds edc:termMeaning for "term" in edc:MeaningKind', viewRules.memberIriForNotation({ turtleFacts, memberClass: 'edc:MeaningKind', storedText: 'term' }).memberIri === 'https://w3id.org/EDUcore/termMeaning', JSON.stringify(viewRules.memberIriForNotation({ turtleFacts, memberClass: 'edc:MeaningKind', storedText: 'term' }))),
		check('the fixed-list rule refuses a string no member carries', /0 members/.test(viewRules.memberIriForNotation({ turtleFacts, memberClass: 'edc:MeaningKind', storedText: 'terms' }).error), 'not refused'),
		check('every one of the 21 element roles maps to its class', Object.keys(viewRules.roleClassIriByRoleValueOf(realRules)).length === 21, JSON.stringify(viewRules.roleClassIriByRoleValueOf(realRules))),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'coverageNeverReports', fromText: '.filter((termCurie) => !rowTermSet.has(termCurie)) };', toText: '.filter(() => false) };', expectRedLabel: 'a rule missing the edc:inHub row is caught, naming edc:inHub' },
		{ twinName: 'agreementNeverCompares', fromText: 'if (!Array.isArray(valueList) || valueList.indexOf(oneSupplied.annotationValue) === -1) {', toText: 'if (!Array.isArray(valueList)) {', expectRedLabel: 'a row claiming a wrong edge type is caught' },
		{ twinName: 'generalAnnotationNeverCompared', fromText: 'if (!Array.isArray(generalValueList) || generalValueList.indexOf(oneSupplied.annotationValue) === -1) {', toText: 'if (!Array.isArray(generalValueList)) {', expectRedLabel: '0.2: a row claiming a wrong value of an annotation with no field of its own is caught' },
		{ twinName: 'furtherListUnchecked', fromText: 'if (!Array.isArray(viewRules.furtherShapeList) ||', toText: 'if (false &&', expectRedLabel: 'a rule file with no furtherShapeList is refused by name' },
		{ twinName: 'acceptsVagueEntry', fromText: "oneMissing.fact.length < 20 || typeof oneMissing.proposedAnnotation !== 'string' || oneMissing.proposedAnnotation.length < 10", toText: "typeof oneMissing.proposedAnnotation !== 'string'", expectRedLabel: 'a vague missing-from-Turtle entry is refused' },
	],
});
harness.report();
