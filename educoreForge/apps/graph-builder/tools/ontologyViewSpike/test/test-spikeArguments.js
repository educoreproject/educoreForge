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
const { spikeConfig: testSpikeConfig, rawSpikeConfig, SPIKE_DIRECTORY_PATH, runChecksWithTwins, check } = require('./testSupport');
const crypto = require('crypto');
const spikeConfig = rawSpikeConfig;

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'spikeArguments.js');
const runsDirectoryPath = path.join(testSpikeConfig.spikeDataDirectoryPath, 'runs');
const runDirectoryCountOf = () => (fs.existsSync(runsDirectoryPath) ? fs.readdirSync(runsDirectoryPath).length : 0);
const runSpikeWith = (argumentList) => spawnSync(process.execPath, [path.join(SPIKE_DIRECTORY_PATH, 'runSpike.js')].concat(argumentList), { encoding: 'utf8', timeout: 60000 });

const countBefore = runDirectoryCountOf();
const wrongGraphRun = runSpikeWith(['--graph=NOT_THE_GRAPH']);
const noGraphRun = runSpikeWith([]);
const noOntologyRun = runSpikeWith([`--graph=${spikeConfig.graphName}`]);
const countAfter = runDirectoryCountOf();

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { graphRefusalOf, configRefusalOf, ontologyChoiceOf } = require(modulePath);
	const sha256Of = (filePath) => crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
	const configRefusalFor = (candidateConfig) => configRefusalOf({ spikeConfig: candidateConfig, fileExists, spikeDirectoryPath: SPIKE_DIRECTORY_PATH });
	const withOntology = (versionText, changeByField) => Object.assign({}, spikeConfig, { ontologyByVersion: Object.assign({}, spikeConfig.ontologyByVersion, { [versionText]: Object.assign({}, spikeConfig.ontologyByVersion[versionText], changeByField) }) });
	const choice02 = ontologyChoiceOf({ ontologyVersionText: '0.2', spikeConfig, sha256Of });
	const choice01 = ontologyChoiceOf({ ontologyVersionText: '0.1', spikeConfig, sha256Of });
	const noChoice = ontologyChoiceOf({ ontologyVersionText: undefined, spikeConfig, sha256Of });
	const unknownChoice = ontologyChoiceOf({ ontologyVersionText: '9.9', spikeConfig, sha256Of });
	const changedChoice = ontologyChoiceOf({ ontologyVersionText: '0.2', spikeConfig: withOntology('0.2', { shapesSha256: '0'.repeat(64) }), sha256Of });
	const fileExists = require('fs').existsSync;
	const withoutPython = Object.assign({}, spikeConfig, { pythonExecutablePath: undefined });
	const missingShapes = withOntology('0.2', { shapesFilePath: '/no/such/shapes.ttl' });
	const missingRules = withOntology('0.1', { viewRulesFileName: 'noSuchRules.json' });
	const bigPages = Object.assign({}, spikeConfig, { pageRowLimit: 6000 });
	const configuredGraphName = spikeConfig.graphName;
	return [
		check('the configured graph is accepted', graphRefusalOf({ graphName: configuredGraphName, configuredGraphName }) === '', 'refused'),
		check('a wrong graph is refused by name', /--graph=NOT_THE_GRAPH is not the graph/.test(graphRefusalOf({ graphName: 'NOT_THE_GRAPH', configuredGraphName })), graphRefusalOf({ graphName: 'NOT_THE_GRAPH', configuredGraphName })),
		check('no graph is refused', /required/.test(graphRefusalOf({ graphName: undefined, configuredGraphName })), 'accepted'),
		check('a configuration with no graph is refused', /names no graphName/.test(graphRefusalOf({ graphName: 'X', configuredGraphName: '' })), 'accepted'),
		check('the real spikeConfig.json is accepted', configRefusalFor(spikeConfig) === '', configRefusalFor(spikeConfig)),
		check('an absent python path is refused by name', /pythonExecutablePath is absent/.test(configRefusalFor(withoutPython)), configRefusalFor(withoutPython)),
		check('a shapes path naming no file is refused by name', /ontology 0.2: shapesFilePath names no file/.test(configRefusalFor(missingShapes)), configRefusalFor(missingShapes)),
		check('pages above 5,000 rows are refused', /pageRowLimit must be/.test(configRefusalFor(bigPages)), configRefusalFor(bigPages)),
		check('a version naming no view rule file is refused by name', /ontology 0.1: viewRulesFileName names no file/.test(configRefusalFor(missingRules)), configRefusalFor(missingRules)),
		check('each configured version is chosen with its own files and view rule', choice02.viewRulesFileName === 'graphViewRules-v0.2.json' && /educoreOntology-v0.2\/educoreOntologyShapes.ttl$/.test(choice02.shapesFilePath) && choice01.viewRulesFileName === 'graphViewRules.json', JSON.stringify([choice01, choice02])),
		check('no --ontology, or one no configuration names, is refused by name', /--ontology=<version> is required/.test(noChoice.error || '') && /--ontology=9.9 is no version/.test(unknownChoice.error || ''), JSON.stringify([noChoice, unknownChoice])),
		check('a Turtle file that no longer has its recorded sha256 is refused', /no longer has sha256 0{64}/.test(changedChoice.error || ''), JSON.stringify(changedChoice)),
		check('runSpike exits 1 with no --ontology, saying why', noOntologyRun.status === 1 && /--ontology=<version> is required/.test(noOntologyRun.stderr + noOntologyRun.stdout), `${noOntologyRun.status} ${noOntologyRun.stderr}`),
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
		{ twinName: 'missingFileAccepted', fromText: '} else if (!fileExists(oneOntology[fieldName])) {', toText: '} else if (false) {', expectRedLabel: 'a shapes path naming no file is refused by name' },
		{ twinName: 'changedTurtleAccepted', fromText: '.filter(([pathFieldName, shaFieldName]) => sha256Of(oneOntology[pathFieldName]) !== oneOntology[shaFieldName])', toText: '.filter(() => false)', expectRedLabel: 'a Turtle file that no longer has its recorded sha256 is refused' },
		{ twinName: 'wrongGraphAccepted', fromText: 'if (graphName !== configuredGraphName) {', toText: 'if (false) {', expectRedLabel: 'a wrong graph is refused by name' },
	],
});
harness.report();
