'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// cedsHubIdentifierListSource.js — the I/O half of the CEDS prompt-scan identifier list (F-9, guardFixes Build 4): forge CEDS in
// memory from the pinned snapshot (vectorize false: no embedding, no Docker, no store), read the hub's declared source id field and
// remodel tables, and hand them to cedsHubIdentifierDerivation. Shared by the drift suite (test/test-cedsHubIdentifierList.js) and
// the writer (tools/writeCedsHubIdentifierList.js), so the two cannot derive differently.
//
//   deriveFromForge({ forger }, callback(errString, { identifierList, forgedNodeCount }))
//   committedListFilePathList() → [{ ownerName, filePath }]  the hub's list and every composed CEDS plugin's copy of it
//
// The forger is passed in, already made by a caller that has bootstrapped process.global (the forge needs xLog and getConfig).

const fs = require('fs');
const path = require('path');

const BUNDLE_DIR_PATH = path.join(__dirname, '..');
const FORGES_DIR_PATH = path.join(BUNDLE_DIR_PATH, '..');
const TREE_ROOT_PATH = path.join(FORGES_DIR_PATH, '..');
const { hubBridging } = require(path.join(__dirname, 'cedsHubBridging'));
const hubDeclaration = require(path.join(__dirname, 'cedsHubDeclaration'));
const derivationLib = require(path.join(__dirname, 'cedsHubIdentifierDerivation'));
const pluginRegistryLib = require(path.join(TREE_ROOT_PATH, 'lib', 'bridge-framework', 'pluginRegistry'));
const promptIdentifierScanLib = require(path.join(TREE_ROOT_PATH, 'lib', 'bridge-framework', 'promptIdentifierScan'));

// remodelTableByHubVersion — every remodel table the hub declares, merged by hub version label (bridgeData/<ref>.json)
const remodelTableByHubVersionOrRefusal = () => {
	const remodelTableByHubVersion = {};
	for (let refIndex = 0; refIndex < hubBridging.remodelTableRefList.length; refIndex++) {
		const tableFilePath = path.join(BUNDLE_DIR_PATH, 'bridgeData', `${hubBridging.remodelTableRefList[refIndex]}.json`);
		if (!fs.existsSync(tableFilePath)) {
			return { error: `${moduleName}: REFUSED — cedsHubBridging declares remodel table '${hubBridging.remodelTableRefList[refIndex]}' but ${tableFilePath} is not on disk` };
		}
		const table = JSON.parse(fs.readFileSync(tableFilePath, 'utf8'));
		Object.keys(table).forEach((hubVersionLabel) => {
			remodelTableByHubVersion[hubVersionLabel] = { ...(remodelTableByHubVersion[hubVersionLabel] || {}), ...table[hubVersionLabel] };
		});
	}
	return { remodelTableByHubVersion };
};

const deriveFromForge = ({ forger }, callback) => {
	const remodelRead = remodelTableByHubVersionOrRefusal();
	if (remodelRead.error) {
		callback(remodelRead.error);
		return;
	}
	forger.forge({ standard: hubBridging.hubToken, version: 'current', vectorize: false }, (forgeError, forgeReport) => {
		if (forgeError) {
			callback(`${moduleName}: the in-memory CEDS forge failed: ${forgeError}`);
			return;
		}
		const forgedNodeList = forgeReport.nodeEdges.nodes;
		const derived = derivationLib.deriveIdentifierListOrRefusal({ forgedNodeList, sourceIdFieldName: hubDeclaration.sourceIdFieldName, remodelTableByHubVersion: remodelRead.remodelTableByHubVersion });
		if (derived.error) {
			callback(derived.error);
			return;
		}
		callback('', { identifierList: derived.identifierList, forgedNodeCount: forgedNodeList.length });
	});
};

// committedListFilePathList — the hub's own list first, then each composed plugin toward this hub that declares a scan, by the
// path its declaration resolves (a 'fromHubWithLegacyListPath' plugin's private copy, whose PATH is in its declarationDigest)
const committedListFilePathList = () => {
	const hubListFilePath = promptIdentifierScanLib.identifierListFilePathFor({ identifierListPath: hubBridging.promptIdentifierScan.identifierListPath, forgesDirPath: FORGES_DIR_PATH, standardKey: hubBridging.hubToken });
	const registry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: FORGES_DIR_PATH });
	const pluginListFilePathList = Object.keys(registry.entryByBridgeName)
		.sort()
		.map((bridgeName) => registry.entryByBridgeName[bridgeName])
		.filter((oneEntry) => oneEntry.targetHub === hubBridging.hubToken && oneEntry.bridgeDeclaration.promptIdentifierScan !== undefined && oneEntry.bridgeDeclaration.promptIdentifierScan.identifierListPath !== null)
		.map((oneEntry) => ({ ownerName: oneEntry.bridgeName, filePath: promptIdentifierScanLib.identifierListFilePathFor({ identifierListPath: oneEntry.bridgeDeclaration.promptIdentifierScan.identifierListPath, forgesDirPath: FORGES_DIR_PATH, standardKey: oneEntry.standardKey }) }));
	// a 'fromHub' plugin resolves to the hub's own file: each file is listed once, under the first owner that names it
	return [{ ownerName: `${hubBridging.hubToken} hub`, filePath: hubListFilePath }]
		.concat(pluginListFilePathList)
		.filter((oneEntry, entryIndex, entryList) => entryList.findIndex((otherEntry) => path.resolve(otherEntry.filePath) === path.resolve(oneEntry.filePath)) === entryIndex);
};

module.exports = { deriveFromForge, committedListFilePathList, moduleName };
