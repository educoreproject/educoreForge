#!/usr/bin/env node
'use strict';

// test-approveStaleHitReaskFlag.js — --approveStaleHitReask (F-4, Build 3): the operator's approval to re-ask a bridge's stale
// cache hits, an exact count per bridge. Resolved beside --confirmJudgedBaseChange with its discipline: a blank, malformed or
// repeated entry is refused; a bridge the recipe lacks, a bridge no --rebridge scope reaches, or --useDebugJudge is refused
// (never ignored); absent means nothing is approved.
//
// Run: node apps/graph-builder/test/test-approveStaleHitReaskFlag.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the --approveStaleHitReask flag: resolution and recipe check

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);
const buildLib = require('../lib/build');

const commandLineWith = (values) => ({ commandLineParameters: { values, switches: {} } });
const recipeBridgeList = [{ source: 'toy', hub: 'toyhub', bridge: 'toyCrosswalkPlugin' }, { source: 'other', hub: 'toyhub', bridge: 'toyDerivedPlugin' }];

const resolveApproval = buildLib.resolveApproveStaleHitReask;
const refusalFor = buildLib.approveStaleHitReaskRefusalFor;
harness.section('resolution');
harness.equal('the two helpers are exported', `${typeof resolveApproval}/${typeof refusalFor}`, 'function/function');
if (typeof resolveApproval !== 'function' || typeof refusalFor !== 'function') {
	harness.report();
} else {
	harness.equal('absent: nothing is approved', JSON.stringify(resolveApproval(commandLineWith({}))), JSON.stringify({ value: {} }));
	harness.equal('a comma list of <bridgeName>:<count>', JSON.stringify(resolveApproval(commandLineWith({ approveStaleHitReask: ['toyCrosswalkPlugin:5,toyDerivedPlugin:12'] }))), JSON.stringify({ value: { toyCrosswalkPlugin: 5, toyDerivedPlugin: 12 } }));
	harness.ok('a bare flag (no value) is refused', /given with no value/.test(String(resolveApproval(commandLineWith({ approveStaleHitReask: true })).error)), JSON.stringify(resolveApproval(commandLineWith({ approveStaleHitReask: true }))));
	['toyCrosswalkPlugin', 'toyCrosswalkPlugin:', 'toyCrosswalkPlugin:0', 'toyCrosswalkPlugin:-3', 'toyCrosswalkPlugin:2.5', ':4', 'toyCrosswalkPlugin:5,'].forEach((badEntryText) => {
		const resolved = resolveApproval(commandLineWith({ approveStaleHitReask: [badEntryText] }));
		harness.ok(`a malformed entry is refused: '${badEntryText}'`, /is not <bridgeName>:<count> with a positive whole count/.test(String(resolved.error)), JSON.stringify(resolved));
	});
	harness.ok('a repeated bridge is refused', /names 'toyCrosswalkPlugin' twice/.test(String(resolveApproval(commandLineWith({ approveStaleHitReask: ['toyCrosswalkPlugin:5,toyCrosswalkPlugin:5'] })).error)), 'repeat');

	harness.section('the recipe, scope and judge check');
	harness.equal('no approval: nothing to check', refusalFor({ approvalCountByBridgeName: {}, bridgeList: recipeBridgeList, rebridgeScope: [], debugJudgeRule: '' }), '');
	harness.equal('a re-judged bridge of the recipe is accepted', refusalFor({ approvalCountByBridgeName: { toyCrosswalkPlugin: 5 }, bridgeList: recipeBridgeList, rebridgeScope: ['toy'], debugJudgeRule: '' }), '');
	harness.equal('--rebridge=all reaches every bridge', refusalFor({ approvalCountByBridgeName: { toyDerivedPlugin: 2 }, bridgeList: recipeBridgeList, rebridgeScope: 'all', debugJudgeRule: '' }), '');
	const unknownRefusal = refusalFor({ approvalCountByBridgeName: { noSuchBridge: 1 }, bridgeList: recipeBridgeList, rebridgeScope: 'all', debugJudgeRule: '' });
	harness.ok('a bridge the recipe lacks is refused, not ignored', /names 'noSuchBridge', which is not a bridge of this recipe.*NOT ignored/.test(unknownRefusal), unknownRefusal);
	const idleRefusal = refusalFor({ approvalCountByBridgeName: { toyDerivedPlugin: 2 }, bridgeList: recipeBridgeList, rebridgeScope: ['toy'], debugJudgeRule: '' });
	harness.ok('a bridge no --rebridge scope reaches is refused (the approval would sit idle)', /names 'toyDerivedPlugin', but no --rebridge scope of this run re-judges it/.test(idleRefusal), idleRefusal);
	const debugRefusal = refusalFor({ approvalCountByBridgeName: { toyCrosswalkPlugin: 5 }, bridgeList: recipeBridgeList, rebridgeScope: 'all', debugJudgeRule: 'digest' });
	harness.ok('with --useDebugJudge it is refused (the debug judge reads no cache)', /given with --useDebugJudge='digest'/.test(debugRefusal), debugRefusal);
	harness.report();
}
