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
const { spikeConfig, SPIKE_DIRECTORY_PATH, runPython, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'viewRules.js');
const realRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const factsRun = runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]);
const turtleFacts = JSON.parse(factsRun.stdoutText);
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
		{ twinName: 'acceptsVagueEntry', fromText: "oneMissing.fact.length < 20 || typeof oneMissing.proposedAnnotation !== 'string' || oneMissing.proposedAnnotation.length < 10", toText: "typeof oneMissing.proposedAnnotation !== 'string'", expectRedLabel: 'a vague missing-from-Turtle entry is refused' },
	],
});
harness.report();
