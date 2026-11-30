#!/usr/bin/env node
'use strict';

// test-judgedBaseFlag.js — --confirmJudgedBaseChange (Build 22 part 2, D18 "record and refuse"): the operator's confirmation
// that a changed judged base is harmless for named bridges. Resolved beside --rebridge with its discipline: a blank or repeated
// name is refused, a name the recipe does not bridge is refused (never ignored), absent means nothing is confirmed.
//
// Run: node apps/graph-builder/test/test-judgedBaseFlag.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the --confirmJudgedBaseChange flag: resolution and recipe check

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);
const buildLib = require('../lib/build');

const commandLineWith = (values) => ({ commandLineParameters: { values, switches: {} } });
const recipeBridgeList = [{ source: 'toy', hub: 'toyhub', bridge: 'toyCrosswalkPlugin' }, { source: 'toy', hub: 'toyhub', bridge: 'toyDerivedPlugin' }];

harness.section('resolution');
const resolveConfirm = buildLib.resolveConfirmJudgedBaseChange;
const refusalFor = buildLib.confirmJudgedBaseChangeRefusalFor;
harness.equal('the two helpers are exported', `${typeof resolveConfirm}/${typeof refusalFor}`, 'function/function');
if (typeof resolveConfirm !== 'function' || typeof refusalFor !== 'function') {
	harness.report();
} else {
	harness.equal('absent: nothing is confirmed', JSON.stringify(resolveConfirm(commandLineWith({}))), JSON.stringify({ value: [] }));
	harness.equal('one name, comma list split', JSON.stringify(resolveConfirm(commandLineWith({ confirmJudgedBaseChange: ['toyCrosswalkPlugin,toyDerivedPlugin'] }))), JSON.stringify({ value: ['toyCrosswalkPlugin', 'toyDerivedPlugin'] }));
	harness.ok('a bare flag (no value) is refused', /given with no value/.test(String(resolveConfirm(commandLineWith({ confirmJudgedBaseChange: true })).error)), JSON.stringify(resolveConfirm(commandLineWith({ confirmJudgedBaseChange: true }))));
	harness.ok('a blank name inside the list is refused', /blank bridge name/.test(String(resolveConfirm(commandLineWith({ confirmJudgedBaseChange: ['toyCrosswalkPlugin,'] })).error)), 'blank');
	harness.ok('a repeated name is refused', /names 'toyCrosswalkPlugin' twice/.test(String(resolveConfirm(commandLineWith({ confirmJudgedBaseChange: ['toyCrosswalkPlugin,toyCrosswalkPlugin'] })).error)), 'repeat');
	harness.section('the recipe check');
	harness.equal('a bridge of the recipe is accepted', refusalFor({ confirmedBridgeNameList: ['toyDerivedPlugin'], bridgeList: recipeBridgeList }), '');
	harness.ok('a name the recipe does not bridge is refused, not ignored', /names 'noSuchBridge', which is not a bridge of this recipe.*NOT ignored/.test(refusalFor({ confirmedBridgeNameList: ['noSuchBridge'], bridgeList: recipeBridgeList })), refusalFor({ confirmedBridgeNameList: ['noSuchBridge'], bridgeList: recipeBridgeList }));
	harness.report();
}
