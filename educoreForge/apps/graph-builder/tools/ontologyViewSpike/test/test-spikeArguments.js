#!/usr/bin/env node
'use strict';

// test-spikeArguments.js — step 11 (its local half): runSpike refuses any graph but the one the query script is wired to,
// before it asks anything of a server. The acceptance run itself is the server half (it needs the demo server; see README).
//
// PROVES:
//   (a) graphRefusalOf refuses no --graph, a wrong --graph and an empty configuration; accepts the configured graph
//   (b) runSpike.js itself exits 1 with the refusal for --graph=NOT_THE_GRAPH and for no --graph, and writes no run directory
//   (c) every spikeConfig.json field is required and checked (self-audit fix): an absent path, a path naming no file and
//       pages above 5,000 rows are refused by name
// RED TWINS: a wrong graph accepted; a missing file accepted.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: runSpike refuses any graph but the configured one, before any server call
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(TREE_ROOT, 'test', 'testLib', 'harness'))(moduleName);
const { spikeConfig, SPIKE_DIRECTORY_PATH, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'spikeArguments.js');
const runsDirectoryPath = path.join(spikeConfig.spikeDataDirectoryPath, 'runs');
const runDirectoryCountOf = () => (fs.existsSync(runsDirectoryPath) ? fs.readdirSync(runsDirectoryPath).length : 0);
const runSpikeWith = (argumentList) => spawnSync(process.execPath, [path.join(SPIKE_DIRECTORY_PATH, 'runSpike.js')].concat(argumentList), { encoding: 'utf8', timeout: 60000 });

const countBefore = runDirectoryCountOf();
const wrongGraphRun = runSpikeWith(['--graph=NOT_THE_GRAPH']);
const noGraphRun = runSpikeWith([]);
const countAfter = runDirectoryCountOf();

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { graphRefusalOf, configRefusalOf } = require(modulePath);
	const fileExists = require('fs').existsSync;
	const withoutPython = Object.assign({}, spikeConfig, { pythonExecutablePath: undefined });
	const missingShapes = Object.assign({}, spikeConfig, { shapesFilePath: '/no/such/shapes.ttl' });
	const bigPages = Object.assign({}, spikeConfig, { pageRowLimit: 6000 });
	const configuredGraphName = spikeConfig.graphName;
	return [
		check('the configured graph is accepted', graphRefusalOf({ graphName: configuredGraphName, configuredGraphName }) === '', 'refused'),
		check('a wrong graph is refused by name', /--graph=NOT_THE_GRAPH is not the graph/.test(graphRefusalOf({ graphName: 'NOT_THE_GRAPH', configuredGraphName })), graphRefusalOf({ graphName: 'NOT_THE_GRAPH', configuredGraphName })),
		check('no graph is refused', /required/.test(graphRefusalOf({ graphName: undefined, configuredGraphName })), 'accepted'),
		check('a configuration with no graph is refused', /names no graphName/.test(graphRefusalOf({ graphName: 'X', configuredGraphName: '' })), 'accepted'),
		check('the real spikeConfig.json is accepted', configRefusalOf({ spikeConfig, fileExists }) === '', configRefusalOf({ spikeConfig, fileExists })),
		check('an absent python path is refused by name', /pythonExecutablePath is absent/.test(configRefusalOf({ spikeConfig: withoutPython, fileExists })), configRefusalOf({ spikeConfig: withoutPython, fileExists })),
		check('a shapes path naming no file is refused by name', /shapesFilePath names no file/.test(configRefusalOf({ spikeConfig: missingShapes, fileExists })), configRefusalOf({ spikeConfig: missingShapes, fileExists })),
		check('pages above 5,000 rows are refused', /pageRowLimit must be/.test(configRefusalOf({ spikeConfig: bigPages, fileExists })), configRefusalOf({ spikeConfig: bigPages, fileExists })),
		check('runSpike exits 1 on a wrong graph, saying why', wrongGraphRun.status === 1 && /NOT_THE_GRAPH is not the graph/.test(wrongGraphRun.stderr + wrongGraphRun.stdout), `${wrongGraphRun.status} ${wrongGraphRun.stderr}`),
		check('runSpike exits 1 with no graph', noGraphRun.status === 1 && /required/.test(noGraphRun.stderr + noGraphRun.stdout), `${noGraphRun.status} ${noGraphRun.stderr}`),
		check('a refused run writes no run directory', countAfter === countBefore, `${countBefore} -> ${countAfter}`),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'missingFileAccepted', fromText: '!fileExists(spikeConfig[fieldName])', toText: 'false', expectRedLabel: 'a shapes path naming no file is refused by name' },
		{ twinName: 'wrongGraphAccepted', fromText: 'if (graphName !== configuredGraphName) {', toText: 'if (false) {', expectRedLabel: 'a wrong graph is refused by name' },
	],
});
harness.report();
