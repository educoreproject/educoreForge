#!/usr/bin/env node
'use strict';

// test-spikeArguments.js — step 11 (its local half): runSpike refuses any graph but the one the query script is wired to,
// before it asks anything of a server. The acceptance run itself is the server half (it needs the demo server; see README).
//
// PROVES:
//   (a) graphRefusalOf refuses no --graph, a wrong --graph and an empty configuration; accepts the configured graph
//   (b) runSpike.js itself exits 1 with the refusal for --graph=NOT_THE_GRAPH and for no --graph, and writes no run directory
// RED TWIN: a wrong graph accepted.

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
	const { graphRefusalOf } = require(modulePath);
	const configuredGraphName = spikeConfig.graphName;
	return [
		check('the configured graph is accepted', graphRefusalOf({ graphName: configuredGraphName, configuredGraphName }) === '', 'refused'),
		check('a wrong graph is refused by name', /--graph=NOT_THE_GRAPH is not the graph/.test(graphRefusalOf({ graphName: 'NOT_THE_GRAPH', configuredGraphName })), graphRefusalOf({ graphName: 'NOT_THE_GRAPH', configuredGraphName })),
		check('no graph is refused', /required/.test(graphRefusalOf({ graphName: undefined, configuredGraphName })), 'accepted'),
		check('a configuration with no graph is refused', /names no graphName/.test(graphRefusalOf({ graphName: 'X', configuredGraphName: '' })), 'accepted'),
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
		{ twinName: 'wrongGraphAccepted', fromText: 'if (graphName !== configuredGraphName) {', toText: 'if (false) {', expectRedLabel: 'a wrong graph is refused by name' },
	],
});
harness.report();
