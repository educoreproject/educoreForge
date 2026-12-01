#!/usr/bin/env node
'use strict';

// writeCedsHubIdentifierList.js — F-9 (guardFixes Build 4): derive the CEDS prompt-scan identifier list from the forged graph
// (lib/cedsHubIdentifierListSource.js) and check or write it. The list's PATHS are inside the composed plugins' declarationDigests;
// its CONTENT is not, so rewriting the content re-keys no decision block. It changes which prompts a re-judge may send.
//
// Run: node forges/ceds/tools/writeCedsHubIdentifierList.js -check | -write | --outputFilePath=<json>
//      -check            compare the hub list and every composed plugin's copy with the derivation; exit 1 on any difference
//      -write            write the derivation to the hub list and to every composed plugin's copy (review the diff before committing)
//      --outputFilePath  write the derivation to that one file only (for review), touching no committed file

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = `
NAME
     ${moduleName} -- derive the CEDS prompt-scan identifier list from the forged graph; check or write it

SYNOPSIS
     ${moduleName} -check | -write | --outputFilePath=<json>

EXIT
     0 the check found no difference, or the write finished;  1 a difference was found, or the run was refused.
`;

const fs = require('fs');
const path = require('path');

const TREE_ROOT_PATH = path.join(__dirname, '..', '..', '..');
require(path.join(TREE_ROOT_PATH, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText });
const { xLog, commandLineParameters } = process.global;
const derivationLib = require(path.join(__dirname, '..', 'lib', 'cedsHubIdentifierDerivation'));
const listSourceLib = require(path.join(__dirname, '..', 'lib', 'cedsHubIdentifierListSource'));
const forgerFactory = require(path.join(TREE_ROOT_PATH, 'apps', 'graph-builder', 'apps', 'forger', 'forger'));
const forger = typeof forgerFactory === 'function' ? forgerFactory() : forgerFactory;

const refuseAndExit = (refusalText) => {
	xLog.error(`${moduleName}: REFUSED: ${refusalText}`);
	process.exit(1);
};

const outputFilePathValue = commandLineParameters.values.outputFilePath;
const outputFilePath = Array.isArray(outputFilePathValue) ? outputFilePathValue[0] : outputFilePathValue;
const chosenModeList = [commandLineParameters.switches.check ? 'check' : '', commandLineParameters.switches.write ? 'write' : '', outputFilePath !== undefined ? 'outputFilePath' : ''].filter(Boolean);
if (chosenModeList.length !== 1) {
	refuseAndExit(`name exactly one of -check, -write, --outputFilePath=<json> (got ${chosenModeList.length === 0 ? 'none' : chosenModeList.join(', ')})`);
}
const chosenMode = chosenModeList[0];
if (chosenMode === 'outputFilePath' && (typeof outputFilePath !== 'string' || outputFilePath === '' || !fs.existsSync(path.dirname(outputFilePath)))) {
	refuseAndExit(`--outputFilePath must name a file in an existing directory (got ${JSON.stringify(outputFilePath)})`);
}

// listFileText — the committed form: a JSON array, one id per line, tab-indented, trailing newline (the form the hub list has had)
const listFileText = (identifierList) => `[\n${identifierList.map((oneIdentifier) => `\t${JSON.stringify(oneIdentifier)}`).join(',\n')}\n]\n`;

listSourceLib.deriveFromForge({ forger }, (deriveError, derived) => {
	if (deriveError) {
		refuseAndExit(deriveError);
		return;
	}
	xLog.status(`${moduleName}: forged ${derived.forgedNodeCount} node(s); derived ${derived.identifierList.length} identifier form(s)`);
	const derivedText = listFileText(derived.identifierList);
	if (chosenMode === 'outputFilePath') {
		fs.writeFileSync(outputFilePath, derivedText);
		xLog.result(`${moduleName}: wrote ${outputFilePath}`);
		return;
	}
	const committedEntryList = listSourceLib.committedListFilePathList();
	if (chosenMode === 'write') {
		committedEntryList.forEach((oneEntry) => fs.writeFileSync(oneEntry.filePath, derivedText));
		xLog.result(`${moduleName}: wrote ${committedEntryList.length} file(s): ${committedEntryList.map((oneEntry) => path.relative(TREE_ROOT_PATH, oneEntry.filePath)).join(', ')}`);
		return;
	}
	const differenceTextList = committedEntryList
		.map((oneEntry) => {
			const committedText = fs.readFileSync(oneEntry.filePath, 'utf8');
			if (committedText === derivedText) {
				return '';
			}
			const { missingList, extraList } = derivationLib.compareIdentifierList({ committedIdentifierList: JSON.parse(committedText), derivedIdentifierList: derived.identifierList });
			return `${oneEntry.ownerName} (${path.relative(TREE_ROOT_PATH, oneEntry.filePath)}): ${missingList.length} missing, ${extraList.length} extra${missingList.length + extraList.length === 0 ? ' (same ids, different bytes)' : ''}`;
		})
		.filter(Boolean);
	if (differenceTextList.length) {
		xLog.error(`${moduleName}: ${differenceTextList.length} of ${committedEntryList.length} list file(s) differ from the derivation:\n  ${differenceTextList.join('\n  ')}`);
		process.exit(1);
		return;
	}
	xLog.result(`${moduleName}: all ${committedEntryList.length} list file(s) equal the derivation`);
});
