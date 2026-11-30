#!/usr/bin/env node
'use strict';

// test-noRebuildMaterialiseBaseIds.js — Build 22 part 2: the no-rebuild proof path (no-rebuild-materialise.js) replays a
// PROTECTED decision block (one that records the base blocks it judged). Its run config must name the two bases exactly as
// build.js does, or the framework refuses every block judged after part 2 ("records the base blocks it judged, but this run
// names none"). The toy framework run here takes its config from the path's own runConfigFor.
//
// Run: node apps/graph-builder/test/test-noRebuildMaterialiseBaseIds.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the no-rebuild proof path names the judged bases when it replays

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);
const path = require('path');
const noRebuildLib = require('../lib/no-rebuild-materialise');
const scenarioLib = require(path.join(__dirname, '..', '..', '..', 'lib', 'bridge-framework', 'test', 'testSupport', 'toyBridgeScenario'));
const toyGraphLib = require(path.join(scenarioLib.FIXTURE_DIR, 'toyGraph'));

const SOURCE_BASE_REF_ID = 'a'.repeat(64);
const HUB_BASE_REF_ID = 'b'.repeat(64);
const toyBridge = { source: 'toy', hub: 'toyhub', bridge: 'toyCrosswalkPlugin', dependencies: ['toy', 'toyhub'] };
const runConfig = noRebuildLib.runConfigFor({
	bridge: toyBridge,
	versionByToken: { toy: toyGraphLib.SOURCE_VERSION, toyhub: toyGraphLib.HUB_VERSION },
	standardNameByToken: { toy: toyGraphLib.SOURCE_STANDARD_NAME, toyhub: toyGraphLib.HUB_NAME },
	baseRefIdByToken: { toy: SOURCE_BASE_REF_ID, toyhub: HUB_BASE_REF_ID },
});

harness.section('the path names both bases');
harness.equal('runConfigFor carries the source base refId', runConfig.sourceBaseBlockRefId, SOURCE_BASE_REF_ID);
harness.equal('runConfigFor carries the hub base refId', runConfig.hubBaseBlockRefId, HUB_BASE_REF_ID);

harness.section('a protected toy block replays through that config');
const scenario = scenarioLib.makeScenario();
scenario.spec.config = { ...scenario.spec.config, sourceBaseBlockRefId: SOURCE_BASE_REF_ID, hubBaseBlockRefId: HUB_BASE_REF_ID };
scenarioLib.runScenario(scenario, (unusedError, first) => {
	const firstRefusal = first.runError || first.constructionError || first.thrownFromRun;
	harness.ok('the freezing run recorded both bases', !firstRefusal, String(firstRefusal || 'frozen'));
	const second = scenarioLib.cloneScenario(scenario);
	second.stores = scenario.stores;
	second.graph = scenarioLib.cloneJson(scenario.graph);
	second.spec.rebridge = false;
	second.spec.config = runConfig;
	scenarioLib.runScenario(second, (unusedSecondError, replayed) => {
		const refusal = replayed.runError || replayed.constructionError || replayed.thrownFromRun;
		harness.ok('the replay through runConfigFor is not refused', !refusal, String(refusal || 'replayed').slice(0, 400));
		const check = replayed.runReport && replayed.runReport.counts ? replayed.runReport.counts.judgedBaseCheck : undefined;
		harness.equal('the bases are reported as matched', check === undefined ? 'absent' : check.status, 'matched');
		harness.report();
	});
});
