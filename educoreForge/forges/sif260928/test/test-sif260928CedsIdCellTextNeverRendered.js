#!/usr/bin/env node
'use strict';

// test-sif260928CedsIdCellTextNeverRendered.js — R17-B3 (F-9, guardFixes Build 4): SIF's CEDS ID cell, carried verbatim as
// cedsIdCellText on 2,231 Fields, is not on SIF's blinding list, and adding it would move both SIF plugins' declarationDigests (the
// blinding list is inside them), so every stored SIF decision block would refuse replay. It is deferred to the next SIF re-judge
// (STAID_HYACINTH ruling, 2026-11-30). This suite proves it is guarded meanwhile, by the subject ALLOW-list the renderer applies
// (evidenceRenderer.derivedSubjectData → graphSeamRules.allowListedPropertiesFor over renderingAllowList.subject):
//
//   (a) neither composed SIF plugin's subject allow-list names cedsIdCellText (nor cedsElementId);
//   (b) the forged graph: 2,231 Fields carry cedsIdCellText and no judged subject (Sif260928Question) carries it;
//   (c) every forged Question, put through the renderer's own allow-list function with each plugin's subject list, renders no
//       cedsIdCellText;
//   (d) the guard holds even if the property ever reached a Question: planted on every Question, it is still not rendered;
//   (e) the check can see it: with cedsIdCellText added to a COPY of the allow-list, the planted value IS rendered.
//
// Pure: forges SIF in memory (vectorize false), no Docker, no judge.
// Run: node forges/sif260928/test/test-sif260928CedsIdCellTextNeverRendered.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- R17-B3: SIF's cedsIdCellText never reaches a judge prompt (guarded by the subject allow-list)

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 every conjunct PASS and the tally was reached;  1 otherwise.
`;
const path = require('path');
require(path.join(__dirname, '..', '..', '..', 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(__dirname, '..', '..', '..', 'test', 'testLib', 'harness'))(moduleName);


const TREE_ROOT_PATH = path.join(__dirname, '..', '..', '..');
const pluginRegistryLib = require(path.join(TREE_ROOT_PATH, 'lib', 'bridge-framework', 'pluginRegistry'));
const graphSeamRulesLib = require(path.join(TREE_ROOT_PATH, 'lib', 'bridge-framework', 'graphSeamRules'));
const forgerFactory = require(path.join(TREE_ROOT_PATH, 'apps', 'graph-builder', 'apps', 'forger', 'forger'));
const forger = typeof forgerFactory === 'function' ? forgerFactory() : forgerFactory;

const CELL_PROPERTY_NAME = 'cedsIdCellText';
const ANSWER_KEY_PROPERTY_NAME = 'cedsElementId';
const SIF_PLUGIN_NAME_LIST = Object.freeze(['sif260928CedsDerivedPlugin', 'sif260928CtdlDerivedPlugin']);
const JUDGED_SUBJECT_LABEL = 'Sif260928Question';
const FIELD_LABEL = 'Sif260928Field';
const EXPECTED_FIELD_WITH_CELL_COUNT = 2231;
const PLANTED_CELL_TEXT = '000102';
const EXPECTED_CONJUNCT_COUNT = 9;

let conjunctCount = 0;
let tallyReached = false;
process.on('exit', () => {
	if (!tallyReached || conjunctCount !== EXPECTED_CONJUNCT_COUNT) {
		process.stdout.write(`${moduleName}: FAILED — ${conjunctCount} of ${EXPECTED_CONJUNCT_COUNT} conjuncts ran, tally ${tallyReached ? 'reached' : 'NOT reached'} (a callback never fired)\n`);
		process.exitCode = 1;
	}
});
const counted = (checkFunction) => (...argumentList) => {
	conjunctCount += 1;
	return checkFunction(...argumentList);
};
const equal = counted(harness.equal);
const ok = counted(harness.ok);

// the renderer's own allow-list step over a node's properties (forged properties are lists; the renderer reads the material as stored)
const renderedNameListFor = ({ properties, allowNameList }) => Object.keys(graphSeamRulesLib.allowListedPropertiesFor({ properties, allowNameList }));

harness.section('(a) the composed SIF plugins\' subject allow-lists');
const registry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: path.join(TREE_ROOT_PATH, 'forges') });
const subjectAllowListByPluginName = SIF_PLUGIN_NAME_LIST.reduce((soFar, pluginName) => ({ ...soFar, [pluginName]: registry.entryByBridgeName[pluginName].bridgeDeclaration.renderingAllowList.subject }), {});
ok('neither subject allow-list names cedsIdCellText or cedsElementId', SIF_PLUGIN_NAME_LIST.every((pluginName) => subjectAllowListByPluginName[pluginName].indexOf(CELL_PROPERTY_NAME) === -1 && subjectAllowListByPluginName[pluginName].indexOf(ANSWER_KEY_PROPERTY_NAME) === -1), JSON.stringify(subjectAllowListByPluginName));

forger.forge({ standard: 'sif260928', version: 'current', vectorize: false }, (forgeError, forgeReport) => {
	equal('the in-memory SIF forge succeeds', forgeError ? String(forgeError) : '', '');
	if (forgeError) {
		tallyReached = true;
		harness.report();
		return;
	}
	const nodeList = forgeReport.nodeEdges.nodes;
	const questionList = nodeList.filter((oneNode) => oneNode.labels.indexOf(JUDGED_SUBJECT_LABEL) !== -1);
	const fieldList = nodeList.filter((oneNode) => oneNode.labels.indexOf(FIELD_LABEL) !== -1);

	harness.section('(b) where the property lives in the forged graph');
	equal('Fields carrying cedsIdCellText', fieldList.filter((oneNode) => oneNode.properties[CELL_PROPERTY_NAME] !== undefined).length, EXPECTED_FIELD_WITH_CELL_COUNT);
	equal('judged subjects (Questions) carrying cedsIdCellText', questionList.filter((oneNode) => oneNode.properties[CELL_PROPERTY_NAME] !== undefined).length, 0);
	ok('there are Questions to judge', questionList.length > 0, `${questionList.length} Question(s)`);

	harness.section('(c) every forged Question, through the renderer\'s allow-list step');
	const renderingQuestionList = SIF_PLUGIN_NAME_LIST.reduce((soFar, pluginName) => soFar.concat(questionList.filter((oneNode) => renderedNameListFor({ properties: oneNode.properties, allowNameList: subjectAllowListByPluginName[pluginName] }).indexOf(CELL_PROPERTY_NAME) !== -1).map((oneNode) => `${pluginName}:${oneNode.stableId}`)), []);
	equal('Questions rendering cedsIdCellText, under either plugin', renderingQuestionList.length, 0);

	harness.section('(d) planted on every Question, it is still not rendered');
	const plantedQuestionPropertiesList = questionList.map((oneNode) => ({ ...oneNode.properties, [CELL_PROPERTY_NAME]: [PLANTED_CELL_TEXT] }));
	const plantedRenderingCount = SIF_PLUGIN_NAME_LIST.reduce((soFar, pluginName) => soFar + plantedQuestionPropertiesList.filter((oneProperties) => renderedNameListFor({ properties: oneProperties, allowNameList: subjectAllowListByPluginName[pluginName] }).indexOf(CELL_PROPERTY_NAME) !== -1).length, 0);
	equal('planted Questions rendering cedsIdCellText, under either plugin', plantedRenderingCount, 0);

	harness.section('(e) the check can see it: the same plant, with the name added to a COPY of the allow-list');
	const widenedAllowNameList = subjectAllowListByPluginName[SIF_PLUGIN_NAME_LIST[0]].concat([CELL_PROPERTY_NAME]);
	const widenedRendering = graphSeamRulesLib.allowListedPropertiesFor({ properties: plantedQuestionPropertiesList[0], allowNameList: widenedAllowNameList });
	ok('the widened copy renders the planted cell', JSON.stringify(widenedRendering[CELL_PROPERTY_NAME]).indexOf(PLANTED_CELL_TEXT) !== -1, JSON.stringify(widenedRendering[CELL_PROPERTY_NAME]));
	equal('the committed allow-list was not touched by the widening', subjectAllowListByPluginName[SIF_PLUGIN_NAME_LIST[0]].indexOf(CELL_PROPERTY_NAME), -1);
	tallyReached = true;
	harness.report();
});
