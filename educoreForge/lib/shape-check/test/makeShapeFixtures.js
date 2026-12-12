#!/usr/bin/env node
'use strict';

// makeShapeFixtures.js — writes the conforming fixture slices test-shapeCheck.js plants its faults into (educoreOntologyForge
// Phase 6). Each is one export group's expected N-Triples lines in lib/graph-view's fixture graph, a small cut of the demo graph
// DEMO_currentAll_261206 whose lines were checked against the Phase 1 spike's exports when it was cut. So every conforming
// fixture is real view output, not hand-written triples. Rerun after graph-view's fixture changes:
//
//   node lib/shape-check/test/makeShapeFixtures.js

const fs = require('fs');
const path = require('path');

const GRAPH_VIEW_FIXTURE_PATH = path.join(__dirname, '..', '..', 'graph-view', 'test', 'fixtures');
const OUTPUT_PATH = path.join(__dirname, 'fixtures');
const fixtureGraph = JSON.parse(fs.readFileSync(path.join(GRAPH_VIEW_FIXTURE_PATH, 'fixtureGraph.json'), 'utf8'));
const exportGroupList = JSON.parse(fs.readFileSync(path.join(GRAPH_VIEW_FIXTURE_PATH, 'exportGroupList.json'), 'utf8')).exportGroupList;

const fixtureList = exportGroupList.map((oneGroup) => {
	const lineList = fixtureGraph.expectedLineListByGroup[oneGroup.groupName];
	if (!Array.isArray(lineList) || lineList.length === 0) {
		throw new Error(`makeShapeFixtures: graph-view's fixture graph holds no lines for group ${oneGroup.groupName}`);
	}
	const fixtureFileName = `${oneGroup.groupName}.nt`;
	fs.writeFileSync(path.join(OUTPUT_PATH, fixtureFileName), `${lineList.join('\n')}\n`);
	return { groupName: oneGroup.groupName, fixtureFileName, shapeCurieList: oneGroup.shapeCurieList, lineCount: lineList.length };
});
fs.writeFileSync(
	path.join(OUTPUT_PATH, 'shapeFixtureList.json'),
	`${JSON.stringify({ about: 'The conforming slices test-shapeCheck.js starts from, one per export group, written by makeShapeFixtures.js from lib/graph-view/test/fixtures/fixtureGraph.json (cut from DEMO_currentAll_261206).', madeFrom: fixtureGraph.madeAt, fixtureList }, null, '\t')}\n`,
);
process.stdout.write(`${fixtureList.length} fixtures written: ${fixtureList.map((oneFixture) => `${oneFixture.fixtureFileName} ${oneFixture.lineCount}`).join(', ')}\n`);
