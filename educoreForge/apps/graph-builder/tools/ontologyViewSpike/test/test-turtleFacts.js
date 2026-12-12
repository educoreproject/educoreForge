#!/usr/bin/env node
'use strict';

// test-turtleFacts.js — step 1 of the spike: the list of terms the ACTIVE shapes use is derived from the shapes file by
// program (lib/turtleFacts.py), never by eye. Hermetic on a fixture, then the expected values on the real 0.1 files.
//
// PROVES:
//   (a) a term reached only through a nested sh:or, an RDF-list sh:path, sh:in, sh:equals or a SPARQL constraint's text is listed
//   (b) a term used only by an sh:deactivated shape is NOT listed (edc:onlyInDeactivated; on 0.1: edc:playedBy, edc:StandardVersion)
//   (c) on the real 0.1 files: 12 active shapes, 2 deactivated, 71 terms (recorded, Phase 5's expected value)
// RED TWINS: walk ignores a nested sh:deactivated; the active list keeps a deactivated top shape; walk does not follow sh:or; SPARQL text not read; sh:equals not read.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the active shapes' term list is derived by program
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
const path = require('path');
const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(TREE_ROOT, 'test', 'testLib', 'harness'))(moduleName);
const { spikeConfig, runPython, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(__dirname, '..', 'lib', 'turtleFacts.py');
const FIXTURE_ONTOLOGY_PATH = path.join(__dirname, 'fixtures', 'miniOntology.ttl');
const FIXTURE_SHAPES_PATH = path.join(__dirname, 'fixtures', 'miniShapes.ttl');

const factsFrom = (modulePath, ontologyPath, shapesPath) => {
	const ran = runPython(modulePath, [ontologyPath, shapesPath]);
	return ran.exitStatus === 0 ? { facts: JSON.parse(ran.stdoutText) } : { error: ran.stderrText };
};

const checksOver = (modulePath) => {
	const fixtureRead = factsFrom(modulePath, FIXTURE_ONTOLOGY_PATH, FIXTURE_SHAPES_PATH);
	if (fixtureRead.error) {
		return [check('fixture: turtleFacts runs', false, fixtureRead.error)];
	}
	const termSet = new Set(fixtureRead.facts.termList.map((oneRow) => oneRow.term));
	const has = (termCurie) => termSet.has(termCurie);
	const realRead = factsFrom(modulePath, spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath);
	const realTermSet = realRead.error ? new Set() : new Set(realRead.facts.termList.map((oneRow) => oneRow.term));
	return [
		check('fixture: turtleFacts runs', true),
		check('fixture: the target class is listed', has('edc:Widget'), [...termSet].join(' ')),
		check('fixture: a property under a nested sh:or is listed', has('edc:colour') && has('edc:part'), [...termSet].join(' ')),
		check('fixture: every step of a list path is listed', has('skos:prefLabel'), [...termSet].join(' ')),
		check('fixture: sh:in members are listed as individuals', fixtureRead.facts.termList.some((r) => r.term === 'edc:red' && r.kind === 'individual'), JSON.stringify(fixtureRead.facts.termList)),
		check('fixture: the sh:equals property is listed', has('edc:copy'), [...termSet].join(' ')),
		check('fixture: a property named only in SPARQL text is listed', has('edc:fromSparql'), [...termSet].join(' ')),
		check('fixture: a term used only by a deactivated shape is NOT listed', !has('edc:onlyInDeactivated') && !has('edc:Hidden'), [...termSet].join(' ')),
		check('fixture: a term under a NESTED deactivated shape is NOT listed', !has('edc:nestedOff'), [...termSet].join(' ')),
		check('fixture: a deactivated top-level shape is not an active shape', fixtureRead.facts.activeShapeList.indexOf('edc:OffShape') === -1, JSON.stringify(fixtureRead.facts.activeShapeList)),
		check('fixture: the deactivated shape is reported as such', JSON.stringify(fixtureRead.facts.deactivatedShapeList) === '["edc:OffShape"]', JSON.stringify(fixtureRead.facts.deactivatedShapeList)),
		check('real 0.1: turtleFacts runs', !realRead.error, realRead.error),
		check('real 0.1: 12 active shapes', !realRead.error && realRead.facts.activeShapeList.length === 12, realRead.error ? '' : JSON.stringify(realRead.facts.activeShapeList)),
		check('real 0.1: HubShape and SlotInOwnHubShape deactivated', !realRead.error && JSON.stringify(realRead.facts.deactivatedShapeList) === '["edc:HubShape","edc:SlotInOwnHubShape"]', realRead.error ? '' : JSON.stringify(realRead.facts.deactivatedShapeList)),
		check('real 0.1: 71 terms', realTermSet.size === 71, `got ${realTermSet.size}`),
		check('real 0.1: edc:playedBy and edc:StandardVersion (deactivated shapes only) are not listed', !realTermSet.has('edc:playedBy') && !realTermSet.has('edc:StandardVersion'), [...realTermSet].join(' ')),
		check('real 0.1: edc:propertyName (sh:equals) and edc:termSlot (SPARQL and path) are listed', realTermSet.has('edc:propertyName') && realTermSet.has('edc:termSlot'), [...realTermSet].join(' ')),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'ignoresDeactivated', fromText: 'if shapeNode in seenSet or isDeactivated(shapeNode):', toText: 'if shapeNode in seenSet:', expectRedLabel: 'fixture: a term under a NESTED deactivated shape is NOT listed' },
		{ twinName: 'activeListKeepsDeactivated', fromText: 'activeShapeList = [s for s in topShapeList if not isDeactivated(s)]', toText: 'activeShapeList = [s for s in topShapeList]', expectRedLabel: 'fixture: a deactivated top-level shape is not an active shape' },
		{ twinName: 'noSparqlText', fromText: 'for selectText in shapesGraph.objects(shapeNode, SH.select):', toText: 'for selectText in []:', expectRedLabel: 'fixture: a property named only in SPARQL text is listed' },
		{ twinName: 'noShOr', fromText: "SH.property, SH.node, SH['or'],", toText: 'SH.property, SH.node,', expectRedLabel: 'fixture: a property under a nested sh:or is listed' },
		{ twinName: 'noShEquals', fromText: 'SH.targetObjectsOf, SH.equals,', toText: 'SH.targetObjectsOf,', expectRedLabel: 'fixture: the sh:equals property is listed' },
	],
});
harness.report();
