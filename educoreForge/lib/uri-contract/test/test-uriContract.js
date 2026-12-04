#!/usr/bin/env node
'use strict';

// test-uriContract.js — gates for lib/uri-contract (ML3.1 Part B; WORKORDER-ML3.1 section 5 "uriContract"). Every gate is built on
// a small STATED world in a temp directory (never the real uriContract, never a production registry spread into a fixture), and every
// refusal is OBSERVED firing on a fixture that states its fault:
//   * the module has NO UPDATE / DELETE path (static scan of lib/uri-contract, with a planted twin), and the file itself refuses
//     an UPDATE or DELETE on every one of the eight tables (the write-once triggers), and a file without them is refused at open;
//   * verify-on-read catches a corrupted decision schema block, schema block and manifest membership;
//   * identity rows are written once (identical = alreadyPresent, different = refused); unknown fields are refused, never dropped;
//   * the tables never hold a registry lib/layer-registry refuses; the seed and the row-for-row agreement, with a red twin;
//   * publishManifest's refusals (hash, closure, reserved label, label reuse) and its idempotence;
//   * the hermetic replay count, its dangling edge, and its refusal of an unreadable block.
//
// Run: node lib/uri-contract/test/test-uriContract.js

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const helpText = () => `
NAME
     ${moduleName} -- gates for lib/uri-contract (the write-once uriContract store)

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

DESCRIPTION
     Builds temp uriContract files from a stated fixture world and proves: no UPDATE or DELETE path in the module and none
     possible in the file; verify-on-read; insert-once identity rows; closed field lists; registry validation on every append;
     the JSON seed and its row-for-row agreement; publishManifest's refusals; the hermetic replay count. No docker, no spend.

EXIT STATUS
     0 all assertions passed;  1 at least one failed.
`;

require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const harness = require('../../../test/testLib/harness')(moduleName);
const uriContractLib = require('../uriContract');
const derivedIndexesLib = require('../derivedIndexes');
const registrySeedLib = require('../registrySeed');
const replayCountLib = require('../replayCount');
const { contentIdForMemberBlockList } = require('../../layer-registry/layerRegistry');
const replayBlock = require('../../replay/replay-block')();
const contentAddress = require('../../content-address/content-address')();
const Database = require('../../../node_modules/better-sqlite3');

const sha256Hex = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'test-uriContract-'));
let scratchFileIndex = 0;
const freshPath = () => path.join(scratchDirPath, `uriContract-${(scratchFileIndex += 1)}.sqlite`);
const createContract = () => {
	const uriContractFilePath = freshPath();
	return { ...uriContractLib.openUriContractFile({ uriContractFilePath, accessMode: 'create', writerActionName: 'seedUriContractFromRegistryJson' }), uriContractFilePath };
};
// sameValue — harness.equal is strict (===); a value with structure is compared by its JSON text
const sameValue = (label, actual, expected) => harness.equal(label, JSON.stringify(actual), JSON.stringify(expected));

// ---------------------------------------------------------------------
// THE STATED WORLD: two agents, a curated layer (one set, two pair blocks) and a judge layer (two member blocks), one status change
// ---------------------------------------------------------------------
const ORGANISATION_IRI = 'https://w3id.org/EDUcore/agent/org/educore';
const PERSON_IRI = 'https://w3id.org/EDUcore/agent/u-0005';
const JUDGE_IRI = 'https://w3id.org/EDUcore/agent/judge/jev:toy:cfg-000000000001';
const agentRegistry = {
	about: 'stated fixture',
	agentList: [
		{ agentIri: ORGANISATION_IRI, agentKind: 'organisation', displayName: 'EDUcore', note: 'the registration authority' },
		{ agentIri: PERSON_IRI, agentKind: 'person', displayName: 'rater 05, survey A' },
		{ agentIri: JUDGE_IRI, agentKind: 'judge', displayName: 'a toy judge' },
	],
};
const blockTextByHash = {};
const frozen = (text) => {
	blockTextByHash[sha256Hex(text)] = text;
	return sha256Hex(text);
};
const curatedSetText = `#curie_map:\n#  toy: urn:toy:\n#object_source_version: "1"\nsubject_id\tpredicate_id\tobject_id\tsubject_source_version\tauthor_id\ntoy:a\tskos:exactMatch\thub:x\t1\t${PERSON_IRI}\n`;
const curatedPairText = `${curatedSetText}#pair\n`;
const judgedMemberTextList = ['{"header":{"toy":1},"decisionRecordList":[]}', '{"header":{"toy":2},"decisionRecordList":[]}'];
const judgedMemberBlockList = judgedMemberTextList.map((frozenText, memberIndex) => ({ pairKey: `toyhub@1::toy${memberIndex}@1::toyBridge::inferred`, decisionBlockHash: frozen(frozenText) }));
const layerRegistryFor = () => ({
	about: 'stated fixture',
	registrationAuthorityIri: ORGANISATION_IRI,
	registrarIri: ORGANISATION_IRI,
	layerList: [
		{
			layerKey: 'toyCurated',
			displayName: 'a toy curator',
			layerKind: 'curated',
			authorAgentIri: PERSON_IRI,
			standardList: [{ standardKey: 'toy', standardName: 'Toy', sourceIri: 'urn:educore:toy:' }],
			hubList: [{ hubKey: 'toyhub', hubName: 'ToyHub', sourceIri: 'urn:educore:hub:ToyHub:' }],
			versionList: [
				{
					administrationRecord: { registrationAuthority: ORGANISATION_IRI, registrar: ORGANISATION_IRI, submitter: PERSON_IRI, publishedAt: '2026-10-01T00:00:00Z', contentId: frozen(curatedSetText), versionTag: 'r1' },
					registrationStatus: 'Candidate',
					authorAgentIri: PERSON_IRI,
					contentIdBasis: 'frozenSetBytes',
					wholeSetBlock: { pairKey: 'layerSet::toyCurated', decisionBlockHash: frozen(curatedSetText) },
					memberBlockList: [{ pairKey: 'toyhub@1::toy@1::layer.toyCurated::curated', decisionBlockHash: frozen(curatedPairText) }],
					sssomPath: '/nowhere/toy.sssom.tsv',
				},
			],
			statusChangeList: [],
		},
		{
			layerKey: 'toyJudge',
			displayName: 'a toy judge layer',
			layerKind: 'judge',
			authorAgentIri: ORGANISATION_IRI,
			standardList: [{ standardKey: 'toy0', standardName: 'Toy0', sourceIri: 'urn:educore:toy0:' }],
			hubList: [{ hubKey: 'toyhub', hubName: 'ToyHub', sourceIri: 'urn:educore:hub:ToyHub:' }],
			versionList: [
				{
					administrationRecord: { registrationAuthority: ORGANISATION_IRI, registrar: ORGANISATION_IRI, submitter: ORGANISATION_IRI, publishedAt: '2026-10-02T00:00:00Z', contentId: contentIdForMemberBlockList(judgedMemberBlockList.slice(0, 1)), versionTag: 'base' },
					registrationStatus: 'Standard',
					authorAgentIri: JUDGE_IRI,
					contentIdBasis: 'sortedMemberBlockHashList',
					memberBlockList: judgedMemberBlockList.slice(0, 1),
					note: 'the first judge version',
				},
				{
					administrationRecord: { registrationAuthority: ORGANISATION_IRI, registrar: ORGANISATION_IRI, submitter: ORGANISATION_IRI, publishedAt: '2026-10-03T00:00:00Z', contentId: contentIdForMemberBlockList(judgedMemberBlockList), versionTag: 'wave1' },
					registrationStatus: 'Standard',
					authorAgentIri: JUDGE_IRI,
					contentIdBasis: 'sortedMemberBlockHashList',
					memberBlockList: judgedMemberBlockList,
					scoreList: [{ againstLayerVersion: 'https://w3id.org/EDUcore/layer/toyCurated/r1', metric: 'agreement', value: 0.5, coverage: 2, reportPath: 'toy/report.json' }],
				},
			],
			statusChangeList: [{ versionTag: 'base', registrationStatus: 'Superseded', changedAt: '2026-10-04T00:00:00Z', changedBy: ORGANISATION_IRI, supersededByVersionTag: 'wave1', note: 'wave1 replaces base' }],
		},
	],
});
const decisionBlockTextFor = (decisionBlockHash) => ({ frozenText: blockTextByHash[decisionBlockHash] === undefined ? null : blockTextByHash[decisionBlockHash] });
const seededContract = () => {
	const created = createContract();
	const seeded = registrySeedLib.seedFromRegistry({ uriContract: created.uriContract, layerRegistry: layerRegistryFor(), agentRegistry, decisionBlockTextFor });
	return { ...created, seeded };
};
// rawHandleFor(filePath) → a raw connection, for planting faults the module itself can never make
const rawHandleFor = (filePath) => new Database(filePath, { fileMustExist: true });

// the manifest fixture: two standardBase blocks, the second requiring the first, sharing one edge and carrying one dangling edge
const headerFor = (standardKey) => ({ blockType: 'standardBase', standardKey, version: '1', stableUriPropertyName: 'stableId', resolutionKey: 'stableId' });
const nodeFor = (stableId) => ({ ref: { source: 'Toy', id: stableId }, labels: ['ForgedNode', 'ToyNode'], stableId, properties: { name: [stableId], parentId: ['toy:root'], ...(stableId === 'toy:a' ? { definition: ['the toy a'] } : {}) } });
const edgeFor = (fromStableId, toStableId) => ({ type: 'HAS_PART', fromRef: { source: 'Toy', id: fromStableId }, toRef: { source: 'Toy', id: toStableId }, properties: { provenanceTier: ['structural'] } });
// one frozen vector, referenced by toy:b's embeddingRef (a 2-dim float32 vector, its id by the grammar-2 recipe)
const toyVectorBuffer = Buffer.alloc(8);
toyVectorBuffer.writeFloatLE(0.25, 0);
toyVectorBuffer.writeFloatLE(-0.5, 4);
const toyVector = { modelVersion: 'toy-model', dims: 2, dtype: 'float32', inputText: 'toy b text', vector: toyVectorBuffer, vectorHash: contentAddress.vectorHashForBytes(toyVectorBuffer) };
toyVector.vectorId = contentAddress.vectorIdForInput({ modelVersion: toyVector.modelVersion, embeddingDims: toyVector.dims, inputText: toyVector.inputText });
const baseText = replayBlock.serializeBlock({ header: headerFor('toy'), nodes: [nodeFor('toy:a'), { ...nodeFor('toy:b'), embeddingRef: toyVector.vectorId, embeddingModelVersion: 'toy-model' }], edges: [edgeFor('toy:a', 'toy:b')] });
const secondText = replayBlock.serializeBlock({ header: headerFor('toy2'), nodes: [nodeFor('toy:c'), nodeFor('toy:a')], edges: [edgeFor('toy:c', 'toy:a'), edgeFor('toy:a', 'toy:b'), edgeFor('toy:c', 'toy:nowhere')] });
// a relationship block: toy:a EXACT_MATCH one ToyHub meaning card, materialised from judgedMemberBlockList[0]'s decision block
const TOY_MEANING_IRI = `https://w3id.org/EDUcore/ToyHub/hub/1.0/${'a'.repeat(64)}`;
const TOY_FORGED_TARGET_STABLE_ID = 'toyhub:term/Beta';
const relationshipText = replayBlock.serializeBlock({
	header: { blockType: 'relationship', pairA: 'toyhub', pairAVersion: '1.0', pairB: 'toy', pairBVersion: '1', producer: 'inferred' },
	nodes: [{ ref: { source: 'ToyHub', id: TOY_MEANING_IRI }, labels: ['ForgedNode', 'HubReference'], stableId: TOY_MEANING_IRI, properties: { name: ['a toy meaning'] } }],
	edges: [
		{ type: 'EXACT_MATCH', fromRef: { source: 'Toy', id: 'toy:a' }, toRef: { source: 'ToyHub', id: TOY_MEANING_IRI }, properties: { mappingKind: ['inferred'], decisionBlockHash: [judgedMemberBlockList[0].decisionBlockHash] } },
		// ⟪hubGeneration phase 0⟫ a declared identity onto the hub standard's FORGED node (not a card): the answer index's row
		{ type: 'DECLARED_CORRESPONDENCE', fromRef: { source: 'Toy', id: 'toy:b' }, toRef: { source: 'ToyHub', id: TOY_FORGED_TARGET_STABLE_ID }, properties: { sourcePredicate: ['owl:sameAs'], matchBasis: ['declaredNodeIdentity'], mappingKind: ['authored'] } },
	],
});
// the hub's own base block, carrying one HubReference card in a domain (as CEDS's base carries its cards)
const hubBaseText = replayBlock.serializeBlock({ header: { blockType: 'standardBase', standardKey: 'toyhub', version: '1.0', stableUriPropertyName: 'stableId', resolutionKey: 'stableId' }, nodes: [{ ref: { source: 'ToyHub', id: TOY_MEANING_IRI }, labels: ['ForgedNode', 'HubReference', 'StandardBase'], stableId: TOY_MEANING_IRI, properties: { name: ['a toy meaning'], hubName: ['ToyHub'], hubVersion: ['1.0'], referenceTier: ['property'], propertyName: ['Has Toy'], propertyKey: ['P000001'], propertyDefinition: ['the toy property'], domainId: ['C000001'], domainName: ['Toys'], domainUri: ['https://example.org/C000001'], domainDefinition: ['all toys'] } }, { ref: { source: 'ToyHub', id: 'https://w3id.org/EDUcore/ToyHub/hub/hubDefinition/ToyHub' }, labels: ['ForgedNode', 'HubDefinition', 'StandardBase'], stableId: 'https://w3id.org/EDUcore/ToyHub/hub/hubDefinition/ToyHub', properties: { name: ['ToyHub'] } }], edges: [] });
const schemaBlockFor = (text, requires) => ({ refId: sha256Hex(text), kind: 'standardBase', subject: 'toy@1_base', version: '1', requires, text, producedBy: 'fixture' });
const memberList = [
	{ position: 0, schemaBlock: schemaBlockFor(baseText, []) },
	{ position: 1, schemaBlock: schemaBlockFor(secondText, [sha256Hex(baseText)]) },
	{ position: 2, schemaBlock: { ...schemaBlockFor(hubBaseText, []), subject: 'toyhub@1_0_base', version: '1.0' } },
	{ position: 3, schemaBlock: { ...schemaBlockFor(relationshipText, [sha256Hex(baseText), sha256Hex(hubBaseText)]), kind: 'relationship', subject: 'toyhub@1_0_rel_toy@1_exact' } },
];
const manifestRefId = contentAddress.manifestKeyForMembership(memberList.map((oneMember) => ({ blockId: oneMember.schemaBlock.refId, position: oneMember.position })));
const toyManifestRecord = { refId: manifestRefId, name: 'toyManifest', description: 'a stated manifest', recipeName: 'toyRecipe', recipeHash: 'a'.repeat(64), recipeFileName: 'toy.recipe.jsonc', basedOnManifestRefId: null, createdAt: '2026-10-26 00:00:00' };
const publishArgs = { manifestRefId, publicLabel: 'educore-2026-10', memberList, frozenVectorList: [toyVector], decisionSchemaBlockList: [], manifestRecord: toyManifestRecord, ancestorRecordList: [], defaultLayerByHub: null, recordedNodeCount: 3, recordedEdgeCount: 2, publishedAt: '2026-10-26T00:00:00Z', publishedByAgentIri: ORGANISATION_IRI, registrationStatus: 'Candidate', registrationAuthority: ORGANISATION_IRI };
// ⟪F-8 R11-H4⟫ a block as production's carry them: a mapped record, a judged abstention with its judge, and an orphan retrieval found no candidate for
const ABSTENTION_JUDGE_MODEL = 'jev:toy:cfg-000000000001';
const abstentionBlockText = JSON.stringify({ header: { matchBasis: 'derived', producerKind: 'inferred', bridgeName: 'toyBridge', judgeKind: ABSTENTION_JUDGE_MODEL, sourceStandardName: 'Toy', sourceVersion: '1', hubName: 'ToyHub', hubVersion: '1' }, decisionRecordList: [{ subjectStableId: 'toy:b', predicate: 'exactMatch', objectStableId: 'https://w3id.org/EDUcore/ToyHub/hub/1/aaaa', classification: 'judged', resolution: 'judged', confidence: 0.9, judge: { judgeModel: ABSTENTION_JUDGE_MODEL } }, { subjectStableId: 'toy:c', predicate: null, objectStableId: null, classification: 'judged', resolution: 'judged', abstained: true, confidence: null, mappingMethod: 'semapv:CompositeMatching', judge: { judgeModel: ABSTENTION_JUDGE_MODEL, category: 'none', choice: 'NONE', rationale: 'no candidate fits toy:c', promptHash: 'p'.repeat(64) } }, { subjectStableId: 'toy:z', predicate: null, objectStableId: null, classification: 'orphan', reason: 'noCandidate', resolution: null }] });
const abstentionBlockHash = sha256Hex(abstentionBlockText);
const abstentionMemberList = [{ pairKey: 'toyhub@1::toy@1::toyBridge::inferred', decisionBlockHash: abstentionBlockHash }];
const abstentionVersion = { administrationRecord: { registrationAuthority: ORGANISATION_IRI, registrar: ORGANISATION_IRI, submitter: ORGANISATION_IRI, publishedAt: '2026-10-07T00:00:00Z', contentId: contentIdForMemberBlockList(abstentionMemberList), versionTag: 'abstain1' }, registrationStatus: 'Candidate', authorAgentIri: JUDGE_IRI, contentIdBasis: 'sortedMemberBlockHashList', memberBlockList: abstentionMemberList };
// =====================================================================
harness.section('NO UPDATE OR DELETE PATH: the module source (static) and the file (the write-once triggers)');
// =====================================================================

const FORBIDDEN_SQL_PATTERN_LIST = [/\bUPDATE\s+\w+\s+SET\b/i, /\bDELETE\s+FROM\b/i, /\bINSERT\s+OR\s+REPLACE\b/i, /\bREPLACE\s+INTO\b/i, /\bDROP\s+(TABLE|TRIGGER|INDEX)\b/i, /\bVACUUM\b/i, /\bON\s+CONFLICT\b[^;]*\bDO\s+UPDATE\b/i];
const forbiddenSqlIn = (sourceText) => FORBIDDEN_SQL_PATTERN_LIST.filter((onePattern) => onePattern.test(sourceText)).map(String);
const moduleSourceList = fs.readdirSync(path.join(__dirname, '..')).filter((fileName) => fileName.endsWith('.js')).map((fileName) => ({ fileName, sourceText: fs.readFileSync(path.join(__dirname, '..', fileName), 'utf8') }));
harness.ok('lib/uri-contract has source files to scan (the scan is not vacuous)', moduleSourceList.length >= 3, moduleSourceList.map((oneFile) => oneFile.fileName).join(', '));
moduleSourceList.forEach(({ fileName, sourceText }) => sameValue(`${fileName} carries no UPDATE / DELETE / REPLACE / DROP / VACUUM statement`, forbiddenSqlIn(sourceText), []));
harness.ok('TWIN: the scan goes red on a planted DELETE FROM', forbiddenSqlIn(`${moduleSourceList[0].sourceText}\nconst plant = 'DELETE FROM agents WHERE 1';`).length === 1);
harness.ok('TWIN: the scan goes red on a planted UPDATE ... SET', forbiddenSqlIn("db.prepare('UPDATE layerVersions SET note = ?')").length === 1);

const writeOnce = seededContract();
harness.ok('the stated world seeds', writeOnce.seeded.error === undefined, writeOnce.seeded.error);
const writeOncePath = writeOnce.uriContractFilePath;
harness.ok('…and a manifest publishes into it, so every table holds a row to refuse editing', writeOnce.uriContract.publishManifest(publishArgs).alreadyPresent === false);
harness.equal('…and a judge version with abstentions, so the abstention tables hold rows too (F-8 R11-H4)', writeOnce.uriContract.appendLayerVersion({ layer: layerRegistryFor().layerList[1], version: abstentionVersion, decisionSchemaBlockList: [{ pairKey: abstentionMemberList[0].pairKey, producerKind: 'inferred', frozenText: abstentionBlockText }] }).error, undefined);
writeOnce.uriContract.close();
const plantedHandle = rawHandleFor(writeOncePath);
uriContractLib.URI_CONTRACT_SCHEMA.tableList.forEach((oneTable) => {
	const firstColumn = oneTable.columnList[0].columnName;
	const updateFault = (() => {
		try {
			plantedHandle.prepare(`UPDATE ${oneTable.tableName} SET ${firstColumn} = ${firstColumn}`).run();
			return '';
		} catch (sqlError) {
			return sqlError.message;
		}
	})();
	const deleteFault = (() => {
		try {
			plantedHandle.prepare(`DELETE FROM ${oneTable.tableName}`).run();
			return '';
		} catch (sqlError) {
			return sqlError.message;
		}
	})();
	harness.match(`raw UPDATE of ${oneTable.tableName} is aborted by the file itself`, updateFault, /uriContract is write-once/);
	harness.match(`raw DELETE from ${oneTable.tableName} is aborted by the file itself`, deleteFault, /uriContract is write-once/);
});
const rowCountAfterPlanting = plantedHandle.prepare('SELECT COUNT(*) AS rowCount FROM layerVersions').get().rowCount;
harness.equal('…and the rows are all still there (4 layer versions: the 3 seeded and the abstention version, F-8 R11-H4)', rowCountAfterPlanting, 4);
plantedHandle.exec('DROP TRIGGER agentsNoUpdate');
plantedHandle.close();
harness.match('TWIN: a file whose write-once trigger was dropped is refused at open', uriContractLib.openUriContractFile({ uriContractFilePath: writeOncePath, accessMode: 'read' }).error, /write-once triggers agentsNoUpdate are absent/);

// =====================================================================
harness.section('ACCESS: no default path, no cold store, no overwrite, writers only for the publish actions');
// =====================================================================

harness.match('a missing path is refused (there is no default uriContract)', uriContractLib.openUriContractFile({ accessMode: 'read' }).error, /uriContractFilePath and an accessMode .* are required/);
harness.match('read of an absent file is refused (never a cold store)', uriContractLib.openUriContractFile({ uriContractFilePath: path.join(scratchDirPath, 'absent.sqlite'), accessMode: 'read' }).error, /does not exist/);
harness.ok('…and nothing was created', !fs.existsSync(path.join(scratchDirPath, 'absent.sqlite')));
harness.match('publish of an absent file is refused', uriContractLib.openUriContractFile({ uriContractFilePath: path.join(scratchDirPath, 'absent.sqlite'), accessMode: 'publish', writerActionName: 'publishLayer' }).error, /does not exist/);
const existingPath = writeOncePath;
harness.match('create over an existing file is refused', uriContractLib.openUriContractFile({ uriContractFilePath: existingPath, accessMode: 'create', writerActionName: 'seedUriContractFromRegistryJson' }).error, /already exists/);
harness.match('a writing mode without a publish action is refused', uriContractLib.openUriContractFile({ uriContractFilePath: freshPath(), accessMode: 'create', writerActionName: 'build' }).error, /for the publish actions only/);
harness.match('publishLayer may not CREATE a uriContract', uriContractLib.openUriContractFile({ uriContractFilePath: freshPath(), accessMode: 'create', writerActionName: 'publishLayer' }).error, /may not create a uriContract/);
const foreignPath = freshPath();
const foreignHandle = new Database(foreignPath);
foreignHandle.exec('CREATE TABLE blocks (refId TEXT)');
foreignHandle.close();
harness.match('a file that is not a uriContract is refused at open', uriContractLib.openUriContractFile({ uriContractFilePath: foreignPath, accessMode: 'read' }).error, /tables are not uriContract's/);

// =====================================================================
harness.section('THE SEED and THE ROW-FOR-ROW AGREEMENT (the tables equal the registry they came from)');
// =====================================================================

const seededWorld = seededContract();
sameValue('the seed reports every row (4 distinct decision schema blocks: the curated set, its pair block, two judged members)', seededWorld.seeded.seedReport, { agentCount: 3, layerCount: 2, versionCount: 3, statusChangeCount: 1, decisionSchemaBlockCount: 4, alreadyPresentCount: 0 });
const agreement = registrySeedLib.registryAgreement({ uriContract: seededWorld.uriContract, layerRegistry: layerRegistryFor(), agentRegistry });
harness.ok('the registry rebuilt from the tables equals the JSON, row for row', agreement.agree, agreement.differenceList.join('; '));
const shiftedRegistry = layerRegistryFor();
shiftedRegistry.layerList[1].versionList[0].note = 'a different note';
const disagreement = registrySeedLib.registryAgreement({ uriContract: seededWorld.uriContract, layerRegistry: shiftedRegistry, agentRegistry });
harness.ok('TWIN: one changed note in the JSON makes the agreement red, naming the version', !disagreement.agree && disagreement.differenceList.indexOf('layer toyJudge version base') !== -1, disagreement.differenceList.join('; '));
const loadedFromTables = seededWorld.uriContract.loadRegistry();
harness.ok('the tables load through lib/layer-registry registryFor', loadedFromTables.error === undefined, loadedFromTables.error);
harness.equal('the effective status after the appended change is Superseded', loadedFromTables.registry.effectiveStatusFor({ layerKey: 'toyJudge', versionTag: 'base' }).registrationStatus, 'Superseded');
harness.equal('a floating layer follows its Standard version', loadedFromTables.registry.currentStandardVersionFor('toyJudge').version.administrationRecord.versionTag, 'wave1');
harness.equal('the score list is carried by the publication status row and comes back on the version', loadedFromTables.registry.versionFor({ layerKey: 'toyJudge', versionTag: 'wave1' }).version.scoreList.length, 1);
const reseeded = registrySeedLib.seedFromRegistry({ uriContract: seededWorld.uriContract, layerRegistry: (() => ({ ...layerRegistryFor(), layerList: layerRegistryFor().layerList.map((oneLayer) => ({ ...oneLayer, statusChangeList: [] })) }))(), agentRegistry, decisionBlockTextFor });
harness.equal('re-seeding identical identity rows answers alreadyPresent for every agent and version', reseeded.seedReport && reseeded.seedReport.alreadyPresentCount, 6);
const unknownTopRegistry = { ...layerRegistryFor(), stray: true };
harness.match('a registry top field uriContract cannot hold is refused', registrySeedLib.seedFromRegistry({ uriContract: createContract().uriContract, layerRegistry: unknownTopRegistry, agentRegistry, decisionBlockTextFor }).error, /top field 'stray'/);
harness.match('a decision block the support store lacks is refused, naming the version', registrySeedLib.seedFromRegistry({ uriContract: createContract().uriContract, layerRegistry: layerRegistryFor(), agentRegistry, decisionBlockTextFor: () => ({ frozenText: null }) }).error, /layer 'toyCurated' version 'r1': decision block .* is not in the support store/);

// =====================================================================
harness.section('INSERT-ONCE IDENTITY, CLOSED FIELDS, AND THE REGISTRY CHECK ON EVERY APPEND');
// =====================================================================

const { uriContract } = seededWorld;
sameValue('an identical agent answers alreadyPresent', uriContract.appendAgent(agentRegistry.agentList[1]), { alreadyPresent: true });
harness.match('the same agentIri with a different displayName is refused', uriContract.appendAgent({ ...agentRegistry.agentList[1], displayName: 'renamed' }).error, /already holds .* with different content/);
harness.match('an agent field uriContract cannot store is refused, never dropped', uriContract.appendAgent({ ...agentRegistry.agentList[1], orcid: 'x' }).error, /carries the field 'orcid'/);
harness.match('a person may not carry a homepage (pseudonymous: a role and aliases)', uriContract.appendAgent({ agentIri: 'https://w3id.org/EDUcore/agent/u-0099', agentKind: 'person', displayName: 'rater 99', homepageIri: 'https://example.org/me' }).error, /carries the field 'homepageIri'/);
harness.match('a person may not carry a judge configuration', uriContract.appendAgent({ agentIri: 'https://w3id.org/EDUcore/agent/u-0099', agentKind: 'person', displayName: 'rater 99', judgeConfiguration: {} }).error, /carries the field 'judgeConfiguration'/);
harness.match('a person whose text carries an e-mail address is refused', uriContract.appendAgent({ agentIri: 'https://w3id.org/EDUcore/agent/u-0099', agentKind: 'person', displayName: 'rater 99', note: 'reach me at someone@example.org' }).error, /carries an e-mail address/);
const fullJudge = { agentIri: 'https://w3id.org/EDUcore/agent/judge/jev:toy:cfg-000000000002', agentKind: 'judge', displayName: 'a configured toy judge', description: 'a judge', homepageIri: 'https://example.org/jev', aliasIriList: ['https://example.org/alias'], judgeConfiguration: { model: 'toy', hitsPerText: 40 } };
sameValue('a judge with a description, homepage, aliases and configuration appends', uriContract.appendAgent(fullJudge), { alreadyPresent: false });
sameValue('…and reads back field for field', uriContract.registryShape().agentRegistry.agentList.find((oneAgent) => oneAgent.agentIri === fullJudge.agentIri), fullJudge);
const judgeLayer = layerRegistryFor().layerList[1];
const thirdBlockText = '{"header":{"toy":3},"decisionRecordList":[]}';
const thirdMemberBlockList = judgedMemberBlockList.concat([{ pairKey: 'toyhub@1::toy2@1::toyBridge::inferred', decisionBlockHash: sha256Hex(thirdBlockText) }]);
const waveTwo = {
	administrationRecord: { registrationAuthority: ORGANISATION_IRI, registrar: ORGANISATION_IRI, submitter: ORGANISATION_IRI, publishedAt: '2026-10-05T00:00:00Z', contentId: contentIdForMemberBlockList(thirdMemberBlockList), versionTag: 'wave2' },
	registrationStatus: 'Candidate',
	authorAgentIri: JUDGE_IRI,
	contentIdBasis: 'sortedMemberBlockHashList',
	memberBlockList: thirdMemberBlockList,
};
harness.match('a version naming a decision block neither offered nor held is refused', uriContract.appendLayerVersion({ layer: judgeLayer, version: waveTwo, decisionSchemaBlockList: [] }).error, /names decision schema block .* which is neither offered nor held/);
harness.match('a version field uriContract cannot store is refused', uriContract.appendLayerVersion({ layer: judgeLayer, version: { ...waveTwo, stray: 1 }, decisionSchemaBlockList: [] }).error, /carries the field 'stray'/);
harness.match('a version the registry refuses (unknown author) is refused before anything is written', uriContract.appendLayerVersion({ layer: judgeLayer, version: { ...waveTwo, authorAgentIri: 'https://w3id.org/EDUcore/agent/nobody' }, decisionSchemaBlockList: [{ pairKey: 'toyhub@1::toy2@1::toyBridge::inferred', producerKind: 'inferred', frozenText: thirdBlockText }] }).error, /is not in the agent registry/);
harness.equal('…and the refused append wrote no decision schema block', uriContract.decisionSchemaBlockTextFor(sha256Hex(thirdBlockText)).frozenText, null);
sameValue('a valid version with its new block appends', uriContract.appendLayerVersion({ layer: judgeLayer, version: waveTwo, decisionSchemaBlockList: [{ pairKey: 'toyhub@1::toy2@1::toyBridge::inferred', producerKind: 'inferred', frozenText: thirdBlockText }] }), { alreadyPresent: false });
const strayBlockText = '{"header":{"toy":"stray"},"decisionRecordList":[]}';
harness.match('the same tag with other content is refused INSIDE the transaction (a tag is never reassigned)', uriContract.appendLayerVersion({ layer: judgeLayer, version: { ...waveTwo, note: 'changed' }, decisionSchemaBlockList: [{ pairKey: 'toyhub@1::toy9@1::toyBridge::inferred', producerKind: 'inferred', frozenText: strayBlockText }] }).error, /layerVersions already holds toyJudge \/ wave2 with different content/);
harness.equal('…and the transaction ROLLED BACK: the block it had already inserted is gone', uriContract.decisionSchemaBlockTextFor(sha256Hex(strayBlockText)).frozenText, null);
harness.match('a status change the registry refuses (successor not a version) is refused', uriContract.appendLayerStatusChange({ layerKey: 'toyJudge', statusChange: { versionTag: 'wave1', registrationStatus: 'Superseded', changedAt: '2026-10-06T00:00:00Z', changedBy: ORGANISATION_IRI, supersededByVersionTag: 'wave9' } }).error, /names its successor/);
harness.ok('a valid status change appends as a new history row', Number.isInteger(uriContract.appendLayerStatusChange({ layerKey: 'toyJudge', statusChange: { versionTag: 'wave1', registrationStatus: 'Superseded', changedAt: '2026-10-06T00:00:00Z', changedBy: ORGANISATION_IRI, supersededByVersionTag: 'wave2' } }).rowId));
harness.equal('…and the version row keeps the status it was published with', uriContract.loadRegistry().registry.versionFor({ layerKey: 'toyJudge', versionTag: 'wave1' }).version.registrationStatus, 'Standard');
const readOnly = uriContractLib.openUriContractFile({ uriContractFilePath: seededWorld.uriContractFilePath, accessMode: 'read' });
harness.ok('a read-mode uriContract offers no writer at all', readOnly.uriContract && readOnly.uriContract.appendAgent === undefined && readOnly.uriContract.publishManifest === undefined && readOnly.uriContract.appendLayerVersion === undefined);

// =====================================================================
harness.section('VERIFY ON READ: a corrupted row is refused, never served');
// =====================================================================

// plantCorruption(filePath, sqlText) — drop the triggers, corrupt one row, restore the triggers (the module can do none of this)
const plantCorruption = (filePath, sqlText, parameterList) => {
	const handle = rawHandleFor(filePath);
	uriContractLib.URI_CONTRACT_SCHEMA.tableList.forEach((oneTable) => ['Update', 'Delete'].forEach((operationWord) => handle.exec(`DROP TRIGGER IF EXISTS ${oneTable.tableName}No${operationWord}`)));
	handle.prepare(sqlText).run(...parameterList);
	uriContractLib.schemaSqlList().filter((oneStatement) => oneStatement.indexOf('CREATE TRIGGER') === 0).forEach((oneStatement) => handle.exec(oneStatement));
	handle.close();
};
const corruptedPath = seededWorld.uriContractFilePath;
readOnly.uriContract.close();
uriContract.close();
const curatedSetHash = sha256Hex(curatedSetText);
plantCorruption(corruptedPath, 'UPDATE decisionSchemaBlocks SET frozenText = ? WHERE decisionSchemaBlockHash = ?', [`${curatedSetText}tampered`, curatedSetHash]);
const reopened = uriContractLib.openUriContractFile({ uriContractFilePath: corruptedPath, accessMode: 'read' });
harness.match('a decision schema block whose text no longer hashes to its address is refused on read', reopened.uriContract.decisionSchemaBlockTextFor(curatedSetHash).error, /fails verify-on-read/);
harness.equal('…an intact block still reads', reopened.uriContract.decisionSchemaBlockTextFor(judgedMemberBlockList[0].decisionBlockHash).frozenText, judgedMemberTextList[0]);
reopened.uriContract.close();

// =====================================================================
harness.section('publishManifest: hash, closure, label, idempotence; a schema block and a membership verified on read');
// =====================================================================

const manifestWorld = seededContract();
harness.match('a manifest whose members do not hash to its refId is refused', manifestWorld.uriContract.publishManifest({ ...publishArgs, manifestRefId: 'f'.repeat(64) }).error, /its members hash to/);
harness.match('a member requiring a block the manifest does not list is refused (the closure is published whole)', manifestWorld.uriContract.publishManifest({ ...publishArgs, memberList: [memberList[1]], manifestRefId: contentAddress.manifestKeyForMembership([{ blockId: memberList[1].schemaBlock.refId, position: 1 }]) }).error, /requires .* which the manifest does not list/);
harness.match('the reserved label sha256 is refused', manifestWorld.uriContract.publishManifest({ ...publishArgs, publicLabel: 'sha256' }).error, /never a reserved word/);
harness.match('a publish without a registration status is refused (no default)', manifestWorld.uriContract.publishManifest({ ...publishArgs, registrationStatus: undefined }).error, /registrationStatus undefined is not/);
harness.match('a member whose text does not hash to its refId is refused', manifestWorld.uriContract.publishManifest({ ...publishArgs, memberList: [{ position: 0, schemaBlock: { ...memberList[0].schemaBlock, text: `${baseText} ` } }, memberList[1], memberList[2], memberList[3]] }).error, /its text does not hash to its refId/);
harness.match('a manifest offered without a vector its member references is refused', manifestWorld.uriContract.publishManifest({ ...publishArgs, frozenVectorList: [] }).error, /references vector .* which frozenVectorList does not carry/);
harness.match('a vector no member references is refused (ONLY what recreates)', manifestWorld.uriContract.publishManifest({ ...publishArgs, frozenVectorList: [toyVector, { ...toyVector, vectorId: 'e'.repeat(64) }] }).error, /which no member references/);
harness.match('a vector whose bytes do not hash to its vectorHash is refused before it is written', manifestWorld.uriContract.publishManifest({ ...publishArgs, frozenVectorList: [{ ...toyVector, vectorHash: 'd'.repeat(64) }] }).error, /payload: the vector bytes hash to/);
harness.match('a vector whose determinants do not hash to its vectorId is refused', manifestWorld.uriContract.publishManifest({ ...publishArgs, frozenVectorList: [{ ...toyVector, inputText: 'another text' }] }).error, /determinants: .* hash to/);
const bareWorld = createContract();
bareWorld.uriContract.appendAgent(agentRegistry.agentList[0]);
harness.match('an edge citing a decision schema block that is neither held nor offered is refused (assertion URIs must resolve)', bareWorld.uriContract.publishManifest({ ...publishArgs, decisionSchemaBlockList: [] }).error, /cites decision schema block .* which is neither held nor offered/);
sameValue('…and offering it publishes', bareWorld.uriContract.publishManifest({ ...publishArgs, decisionSchemaBlockList: [{ pairKey: judgedMemberBlockList[0].pairKey, producerKind: 'inferred', frozenText: judgedMemberTextList[0] }] }).alreadyPresent, false);
harness.equal('…and a block a manifest brings is indexed in that same publish', bareWorld.uriContract.decisionBlockFormFor(judgedMemberBlockList[0].decisionBlockHash).blockForm.blockForm, 'machine');
bareWorld.uriContract.close();
harness.match('a decision schema block no member edge cites is refused', manifestWorld.uriContract.publishManifest({ ...publishArgs, decisionSchemaBlockList: [{ pairKey: 'x::y::z::authored', producerKind: 'authored', frozenText: 'an uncited block' }] }).error, /which no member edge cites/);
const nullRequiresWorld = createContract();
nullRequiresWorld.uriContract.appendAgent(agentRegistry.agentList[0]);
const nullRequiresMemberList = [{ position: 0, schemaBlock: { ...memberList[0].schemaBlock, requires: null } }];
const nullRequiresManifestRefId = contentAddress.manifestKeyForMembership([{ blockId: memberList[0].schemaBlock.refId, position: 0 }]);
harness.equal('a member whose requires is NULL (the store\'s "no requirement") publishes', nullRequiresWorld.uriContract.publishManifest({ ...publishArgs, manifestRefId: nullRequiresManifestRefId, publicLabel: 'null-requires', memberList: nullRequiresMemberList }).alreadyPresent, false);
harness.equal('…and reads back as null, never rewritten to []', nullRequiresWorld.uriContract.schemaBlockFor(memberList[0].schemaBlock.refId).schemaBlock.requires, null);
nullRequiresWorld.uriContract.close();
harness.match('a publish without the manifest record (the recipe subgraph\'s source) is refused', manifestWorld.uriContract.publishManifest({ ...publishArgs, manifestRecord: undefined }).error, /manifestRecord must be an object/);
harness.match('…and an ancestor record with a field the store does not hold is refused', manifestWorld.uriContract.publishManifest({ ...publishArgs, ancestorRecordList: [{ refId: 'x', stray: 1 }] }).error, /an ancestor record must be an object carrying only/);
const firstPublish = manifestWorld.uriContract.publishManifest(publishArgs);
harness.ok('the manifest publishes', firstPublish.error === undefined && firstPublish.alreadyPresent === false, firstPublish.error);
harness.equal('re-publishing the same manifest under the same label is alreadyPresent', manifestWorld.uriContract.publishManifest(publishArgs).alreadyPresent, true);
harness.match('the same label for another manifest is refused (a label is never reassigned)', manifestWorld.uriContract.publishManifest({ ...publishArgs, memberList: [memberList[0]], manifestRefId: contentAddress.manifestKeyForMembership([{ blockId: memberList[0].schemaBlock.refId, position: 0 }]) }).error, /already published/);
const readBack = manifestWorld.uriContract.publishedManifestFor({ publicLabel: 'educore-2026-10' });
sameValue('it reads back by label with its members, its status and its URIs', [readBack.publishedManifest.memberList.length, readBack.publishedManifest.effectiveRegistrationStatus, readBack.publishedManifest.uri, readBack.publishedManifest.uriByContent], [4, 'Candidate', 'https://w3id.org/EDUcore/manifest/educore-2026-10', `https://w3id.org/EDUcore/manifest/sha256/${manifestRefId}`]);
sameValue('the frozen vector reads back verified, decoded as getVector decodes it', manifestWorld.uriContract.frozenVectorFor(toyVector.vectorId).frozenVector.vector, [0.25, -0.5]);
sameValue('the manifest record and ancestors read back as published', [manifestWorld.uriContract.publishedManifestFor({ manifestRefId }).publishedManifest.manifestRecord, manifestWorld.uriContract.publishedManifestFor({ manifestRefId }).publishedManifest.ancestorRecordList], [toyManifestRecord, []]);
harness.equal('…and by hash', manifestWorld.uriContract.publishedManifestFor({ manifestRefId }).publishedManifest.publicLabel, 'educore-2026-10');
const reader = uriContractLib.uriContractReaderFor({ uriContractFilePath: manifestWorld.uriContractFilePath });
// answerOf(readerFunction, argument) → { errorText, answer }: the reader is callback-style (lane A's interface) and answers synchronously
const answerOf = (readerFunction, argument) => {
	const captured = { errorText: 'no callback', answer: undefined };
	readerFunction(argument, (readError, answer) => {
		captured.errorText = readError;
		captured.answer = answer;
	});
	return captured;
};
// ⟪F-8 R11-H4⟫ twenty-nine: abstentionRowFor and decisionBlockPublicationFor joined the twenty-seven; ⟪hubGeneration phase 0⟫ thirty: declaredCorrespondenceListFor;
// ⟪ruling (B), 2026-12-04⟫ thirty-one: declaredCorrespondenceIndexStateFor
sameValue('the uriContractReader lane A is injected with exposes exactly its thirty-one functions', Object.keys(reader.uriContractReader).sort(), ['abstentionRowFor', 'agentListFor', 'agentRecordFor', 'assertionRowFor', 'curatedAssertionRowFor', 'decisionBlockFormFor', 'decisionBlockPublicationFor', 'decisionSchemaBlockFor', 'declaredCorrespondenceIndexStateFor', 'declaredCorrespondenceListFor', 'elementAssertionRowListFor', 'elementRecordFor', 'hubDomainCardListFor', 'hubDomainListFor', 'layerHistoryFor', 'layerListFor', 'layerVersionRecordFor', 'manifestElementListFor', 'manifestHoldsHubFor', 'manifestHubListFor', 'manifestInventoryFor', 'manifestListHoldingElementFor', 'manifestStandardListFor', 'mappedElementPageFor', 'mappingsToMeaningFor', 'meaningCardFor', 'publishedLayerVersionListForStandard', 'publishedManifestFor', 'publishedManifestListFor', 'rootCountsFor', 'schemaBlockFor']);
sameValue('decisionSchemaBlockFor answers { decisionBlockHash, pairKey, frozenText }', Object.keys(answerOf(reader.uriContractReader.decisionSchemaBlockFor, judgedMemberBlockList[0].decisionBlockHash).answer).sort(), ['decisionBlockHash', 'frozenText', 'pairKey']);
sameValue('schemaBlockFor answers { schemaBlockRefId, blockKind, subject, version, text }', Object.keys(answerOf(reader.uriContractReader.schemaBlockFor, sha256Hex(baseText)).answer).sort(), ['blockKind', 'schemaBlockRefId', 'subject', 'text', 'version']);
sameValue('an absent hash answers null, not an error', answerOf(reader.uriContractReader.schemaBlockFor, '0'.repeat(64)), { errorText: '', answer: null });
const manifestAnswer = answerOf(reader.uriContractReader.publishedManifestFor, { publicLabel: 'educore-2026-10' }).answer;
sameValue('publishedManifestFor answers the identity row, ordered members, latest status and publishedAt', [Object.keys(manifestAnswer).sort(), manifestAnswer.memberList, manifestAnswer.latestStatus], [['defaultLayerByHub', 'latestStatus', 'manifestRefId', 'memberList', 'publicLabel', 'publishedAt'], [{ schemaBlockRefId: sha256Hex(baseText), position: 0 }, { schemaBlockRefId: sha256Hex(secondText), position: 1 }, { schemaBlockRefId: sha256Hex(hubBaseText), position: 2 }, { schemaBlockRefId: sha256Hex(relationshipText), position: 3 }], { registrationStatus: 'Candidate', changedAt: '2026-10-26T00:00:00Z' }]);
const judgeRecord = answerOf(reader.uriContractReader.agentRecordFor, JUDGE_IRI).answer;
sameValue('agentRecordFor computes the judge\'s record: its versions, their effective status, their counts', judgeRecord.layersAuthored.map((oneLayer) => [oneLayer.layerKey, oneLayer.versionList.map((oneVersion) => [oneVersion.versionTag, oneVersion.effectiveRegistrationStatus, oneVersion.roleList.join('+'), oneVersion.assertionCount, oneVersion.abstentionCount])]), [['toyJudge', [['base', 'Superseded', 'versionAuthor', 0, 0], ['wave1', 'Standard', 'versionAuthor', 0, 0]]]]);
sameValue('…its scores and its first and last contribution', [judgeRecord.scores.length, judgeRecord.firstContributionAt, judgeRecord.lastContributionAt], [1, '2026-10-02T00:00:00Z', '2026-10-03T00:00:00Z']);
const personRecord = answerOf(reader.uriContractReader.agentRecordFor, PERSON_IRI).answer;
sameValue('a curated set is counted by its rows (one assertion, no abstention)', personRecord.layersAuthored[0].versionList.map((oneVersion) => [oneVersion.assertionCount, oneVersion.abstentionCount]), [[1, 0]]);
harness.equal('an unknown agent answers null', answerOf(reader.uriContractReader.agentRecordFor, 'https://w3id.org/EDUcore/agent/nobody').answer, null);

// =====================================================================
harness.section('THE COMPUTED RELATIONS (lane A\'s twelve relation functions) and the DERIVED tables they read');
// =====================================================================
const callOf = (readerFunction, ...argumentList) => {
	const captured = { errorText: 'no callback', answer: undefined };
	readerFunction(...argumentList, (readError, answer) => {
		captured.errorText = readError;
		captured.answer = answer;
	});
	return captured;
};
const relationReader = reader.uriContractReader;
sameValue('1 elementRecordFor: the node, its parent, its siblings (code-point order), its definition text verbatim', callOf(relationReader.elementRecordFor, { standardName: 'Toy', standardVersion: '1', elementStableId: 'toy:a' }).answer, { schemaBlockRefId: sha256Hex(baseText), node: { stableId: 'toy:a', labels: ['ForgedNode', 'ToyNode'], properties: { definition: ['the toy a'], name: ['toy:a'], parentId: ['toy:root'] } }, parentStableId: 'toy:root', siblingStableIdList: ['toy:b'], definitionText: 'the toy a' });
sameValue('…an element no published manifest holds answers null', callOf(relationReader.elementRecordFor, { standardName: 'Toy', standardVersion: '1', elementStableId: 'toy:nowhere' }), { errorText: '', answer: null });
sameValue('2 publishedLayerVersionListForStandard: the versions with a member block for Toy0@1, with their effective status', callOf(relationReader.publishedLayerVersionListForStandard, { standardName: 'Toy0', standardVersion: '1' }).answer, [{ layerKey: 'toyJudge', versionTag: 'base', registrationStatus: 'Superseded' }, { layerKey: 'toyJudge', versionTag: 'wave1', registrationStatus: 'Standard' }]);
sameValue('3 mappingsToMeaningFor: per manifest, standard, first-publishing layer version and relation, the element count', callOf(relationReader.mappingsToMeaningFor, TOY_MEANING_IRI).answer, [{ manifestRefId, standardName: 'Toy', standardVersion: '1', layerKey: 'toyJudge', versionTag: 'base', relationType: 'EXACT_MATCH', elementCount: 1 }]);
const history = callOf(relationReader.layerHistoryFor, 'toyJudge').answer;
sameValue('4 layerHistoryFor: every version with its whole status history (publication row first) and its scores', history.versionList.map((oneVersion) => [oneVersion.versionTag, oneVersion.statusHistory.map((oneStatus) => oneStatus.registrationStatus), oneVersion.scores === null ? null : oneVersion.scores.length]), [['base', ['Standard', 'Superseded'], null], ['wave1', ['Standard'], 1]]);
const versionRecord = callOf(relationReader.layerVersionRecordFor, { layerKey: 'toyCurated', versionTag: 'r1' }).answer;
sameValue('5 layerVersionRecordFor: counts by standard and by hub, from the member blocks; the abstention rate', [versionRecord.countByStandard, versionRecord.countByHub, versionRecord.abstentionRate, versionRecord.latestStatus.registrationStatus], [{ toy: { rowCount: 1, mappedCount: 1, abstainedCount: 0 } }, { ToyHub: { rowCount: 1, mappedCount: 1, abstainedCount: 0 } }, 0, 'Candidate']);
const inventory = callOf(relationReader.manifestInventoryFor, { publicLabel: 'educore-2026-10' }).answer;
sameValue('6 manifestInventoryFor: standards, hubs, the wholly-cited layer versions, the recorded counts', [inventory.standardList, inventory.hubList, inventory.layerVersionList, inventory.nodeCount, inventory.edgeCount], [[{ standardName: 'Toy', standardVersion: '1' }, { standardName: 'ToyHub', standardVersion: '1.0' }], [{ hubName: 'ToyHub', hubVersion: '1.0' }], [{ layerKey: 'toyJudge', versionTag: 'base' }], 3, 2]);
sameValue('7 rootCountsFor', callOf(relationReader.rootCountsFor).answer, { manifestCount: 1, layerCount: 2, layerVersionCount: 3, agentCount: 3 });
sameValue('8 publishedManifestListFor, page 1', callOf(relationReader.publishedManifestListFor, { pageNumber: 1, pageSize: 10 }).answer, { totalCount: 1, manifestList: [{ manifestRefId, publicLabel: 'educore-2026-10', publishedAt: '2026-10-26T00:00:00Z', latestStatus: { registrationStatus: 'Candidate', changedAt: '2026-10-26T00:00:00Z' } }] });
harness.match('…page 0 is refused (pages are numbered from 1)', callOf(relationReader.publishedManifestListFor, { pageNumber: 0, pageSize: 10 }).errorText, /pages are numbered from 1/);
// ⟪F-8 R11-H5⟫ elementCount counts the elements that HAVE an element address: ToyHub's two nodes are a card and its HubDefinition, both
// absolute IRIs that edcUri.mint refuses as element paths (as CTDL's and CEDS's cards are), so ToyHub counts 0 (it counted 2 before the fix)
sameValue('9 manifestStandardListFor: one row per base block with the count of its elements that have an element address', callOf(relationReader.manifestStandardListFor, { manifestRefId }).answer.standardList, [{ standardName: 'Toy', standardVersion: '1', standardKey: 'toy', elementCount: 2, schemaBlockRefId: sha256Hex(baseText) }, { standardName: 'Toy', standardVersion: '1', standardKey: 'toy2', elementCount: 2, schemaBlockRefId: sha256Hex(secondText) }, { standardName: 'ToyHub', standardVersion: '1.0', standardKey: 'toyhub', elementCount: 0, schemaBlockRefId: sha256Hex(hubBaseText) }]);
sameValue('10 manifestElementListFor (F-8 R11-H5): a held standard none of whose elements has an element address answers an EMPTY page, never its cards, never null', callOf(relationReader.manifestElementListFor, { manifestRefId }, { standardName: 'ToyHub', standardVersion: '1.0', pageNumber: 1, pageSize: 10 }).answer, { totalCount: 0, elementList: [] });
sameValue('10 manifestElementListFor: distinct elements in code-point order, paged', callOf(relationReader.manifestElementListFor, { manifestRefId }, { standardName: 'Toy', standardVersion: '1', pageNumber: 2, pageSize: 2 }).answer, { totalCount: 3, elementList: [{ elementStableId: 'toy:c', role: null }] });
sameValue('11 agentListFor: profiles in registration order', callOf(relationReader.agentListFor, { pageNumber: 1, pageSize: 2 }).answer, { totalCount: 3, agentList: [{ profile: agentRegistry.agentList[0] }, { profile: agentRegistry.agentList[1] }] });
sameValue('13 manifestHubListFor: the hub, its card and domain counts (the HubDefinition node, whose id parses as a meaning, is NOT a card)', callOf(relationReader.manifestHubListFor, { manifestRefId }).answer.hubList, [{ hubName: 'ToyHub', hubVersion: '1.0', hubSegment: 'ToyHub', hubReleaseSegment: '1.0', cardCount: 1, domainCount: 1 }]);
sameValue('14 hubDomainListFor: the domains in domainId order, paged', callOf(relationReader.hubDomainListFor, { manifestRefId }, { hubSegment: 'ToyHub', hubReleaseSegment: '1.0', pageNumber: 1, pageSize: 10 }).answer, { totalCount: 1, domainList: [{ domainId: 'C000001', domainName: 'Toys', domainUri: 'https://example.org/C000001', domainDefinition: 'all toys', cardCount: 1 }] });
sameValue('15 hubDomainCardListFor: the cards with their definition (a property card: its propertyDefinition)', callOf(relationReader.hubDomainCardListFor, { manifestRefId }, { hubSegment: 'ToyHub', hubReleaseSegment: '1.0', domainId: 'C000001', pageNumber: 1, pageSize: 10 }).answer, { totalCount: 1, cardList: [{ meaningIri: TOY_MEANING_IRI, label: 'a toy meaning', definition: 'the toy property', propertyName: 'Has Toy', propertyKey: 'P000001', referenceTier: 'property' }] });
// ⟪cardUriAnswers⟫ what the store knows, and what it says of a thing it does not
sameValue('10 manifestElementListFor: a standard the manifest does not hold answers null, not an empty page', callOf(relationReader.manifestElementListFor, { manifestRefId }, { standardName: 'NoSuch', standardVersion: '1', pageNumber: 1, pageSize: 10 }).answer, null);
sameValue('14 hubDomainListFor: a hub the manifest does not hold answers null, not an empty page', callOf(relationReader.hubDomainListFor, { manifestRefId }, { hubSegment: 'NoSuch', hubReleaseSegment: '1.0', pageNumber: 1, pageSize: 10 }).answer, null);
sameValue('15 hubDomainCardListFor: a domain the hub does not hold answers null, not an empty page', callOf(relationReader.hubDomainCardListFor, { manifestRefId }, { hubSegment: 'ToyHub', hubReleaseSegment: '1.0', domainId: 'NoSuch', pageNumber: 1, pageSize: 10 }).answer, null);
const toyCard = callOf(relationReader.meaningCardFor, TOY_MEANING_IRI).answer;
sameValue('16 meaningCardFor: the facts the card listing gives, and the manifests holding it', [toyCard.label, toyCard.definition, toyCard.propertyKey, toyCard.referenceTier, toyCard.domainUri, toyCard.manifestList.map((oneManifest) => oneManifest.publicLabel)], ['a toy meaning', 'the toy property', 'P000001', 'property', 'https://example.org/C000001', ['educore-2026-10']]);
sameValue('16 meaningCardFor: a card no listed block holds answers null', callOf(relationReader.meaningCardFor, `https://w3id.org/EDUcore/ToyHub/hub/1.0/${'0'.repeat(64)}`).answer, null);
const toyMappedPage = callOf(relationReader.mappedElementPageFor, TOY_MEANING_IRI, { pageNumber: 1, pageSize: 10 }).answer;
sameValue('17 mappedElementPageFor: each element once, with its relation, its layer and the manifests saying so', [toyMappedPage.totalCount, toyMappedPage.distinctElementCount, toyMappedPage.mappedElementList.map((oneRow) => [oneRow.standardName, oneRow.elementStableId, oneRow.relationType, oneRow.manifestRefIdList.length])], [1, 1, [['Toy', 'toy:a', 'EXACT_MATCH', 1]]]);
harness.match('17 mappedElementPageFor: page 0 is refused', callOf(relationReader.mappedElementPageFor, TOY_MEANING_IRI, { pageNumber: 0, pageSize: 10 }).errorText, /numbered from 1/);
sameValue('18 manifestListHoldingElementFor: the manifests holding an element', callOf(relationReader.manifestListHoldingElementFor, { standardName: 'Toy', standardVersion: '1', elementStableId: 'toy:a' }).answer.map((oneManifest) => oneManifest.publicLabel), ['educore-2026-10']);
sameValue('18 manifestListHoldingElementFor: nothing holds an element that is not there', callOf(relationReader.manifestListHoldingElementFor, { standardName: 'Toy', standardVersion: '1', elementStableId: 'toy:nowhere' }).answer, []);
sameValue('19 manifestHoldsHubFor: a held hub, and one that is not', [callOf(relationReader.manifestHoldsHubFor, { manifestRefId }, { hubSegment: 'ToyHub' }).answer, callOf(relationReader.manifestHoldsHubFor, { manifestRefId }, { hubSegment: 'NoSuch' }).answer], [true, false]);
sameValue('12 layerListFor: each layer, its version count, its current Standard version', callOf(relationReader.layerListFor).answer, [{ layerKey: 'toyCurated', displayName: 'a toy curator', layerKind: 'curated', versionCount: 1, currentStandardVersionTag: null }, { layerKey: 'toyJudge', displayName: 'a toy judge layer', layerKind: 'judge', versionCount: 2, currentStandardVersionTag: 'wave1' }]);
// ⟪F-8 R11-H4⟫ 16: the 12 sources before, plus one decisionBlockAbstentions source for each of the world's 4 decision blocks;
// ⟪hubGeneration phase 0⟫ 20: plus one schemaBlockDeclaredCorrespondences source for each of the manifest's 4 schema blocks
sameValue('the derived tables verify: every source recomputes to its stored rows, none absent', reader.uriContract.verifyDerivedIndexes(), { verifiedSourceCount: 20, absentSourceCount: 0, differenceList: [] });
// ⟪hubGeneration phase 0, WORLDLY_CARAFE ruling (2)⟫ 21: who declares a correspondence to a forged node
sameValue('21 declaredCorrespondenceListFor: the forged node lists the source element declaring it, its predicate and basis verbatim, and the manifest', callOf(relationReader.declaredCorrespondenceListFor, { standardName: 'ToyHub', standardVersion: '1.0', elementStableId: TOY_FORGED_TARGET_STABLE_ID }).answer, [{ subjectStandardName: 'Toy', subjectStandardVersion: '1', subjectStableId: 'toy:b', sourcePredicate: 'owl:sameAs', matchBasis: 'declaredNodeIdentity', manifestRefIdList: [manifestRefId] }]);
sameValue('21 declaredCorrespondenceListFor: a forged node nothing declares answers an empty list', callOf(relationReader.declaredCorrespondenceListFor, { standardName: 'Toy', standardVersion: '1', elementStableId: 'toy:a' }).answer, []);
sameValue('21 declaredCorrespondenceListFor: the meaning card the EXACT_MATCH reaches is no declared correspondence (it stays an answer edge)', callOf(relationReader.declaredCorrespondenceListFor, { standardName: 'ToyHub', standardVersion: '1.0', elementStableId: TOY_MEANING_IRI }).answer, []);
sameValue('21 declaredCorrespondenceListFor: another version of the target standard answers an empty list', callOf(relationReader.declaredCorrespondenceListFor, { standardName: 'ToyHub', standardVersion: '2.0', elementStableId: TOY_FORGED_TARGET_STABLE_ID }).answer, []);
harness.match('the reader factory refuses an absent file', uriContractLib.uriContractReaderFor({ uriContractFilePath: path.join(scratchDirPath, 'absent.sqlite') }).error, /does not exist/);
reader.uriContract.close();

// =====================================================================
harness.section('F-8 R11-H5: a standard\'s element listing and count hold only the elements that have an element address (the CEDS shape)');
// =====================================================================
// a CEDS base block as production's holds it: one terms element (spelled ceds:P000001 in its URI), one meaning-shaped node and one rdf
// vocabulary term. edcUri's elementPathPrefixDeclaration gives CEDS element addresses only inside https://w3id.org/CEDStandards/terms/.
const CEDS_TERM_STABLE_ID = 'https://w3id.org/CEDStandards/terms/P000001';
const cedsNodeFor = (stableId) => ({ ref: { source: 'CEDS', id: stableId }, labels: ['ForgedNode', 'CedsNode'], stableId, properties: { name: [stableId] } });
const cedsBaseText = replayBlock.serializeBlock({ header: { blockType: 'standardBase', standardKey: 'ceds', version: '14.0.0.0', stableUriPropertyName: 'stableId', resolutionKey: 'stableId' }, nodes: [cedsNodeFor(CEDS_TERM_STABLE_ID), cedsNodeFor(`https://w3id.org/EDUcore/CEDStandards/hub/14.0.0.0/${'b'.repeat(64)}`), cedsNodeFor('rdf:Property')], edges: [] });
const cedsMemberList = [{ position: 0, schemaBlock: { refId: sha256Hex(cedsBaseText), kind: 'standardBase', subject: 'ceds@14_0_0_0_base', version: '14.0.0.0', requires: [], text: cedsBaseText, producedBy: 'fixture' } }];
const cedsManifestRefId = contentAddress.manifestKeyForMembership([{ blockId: sha256Hex(cedsBaseText), position: 0 }]);
const cedsWorld = createContract();
cedsWorld.uriContract.appendAgent(agentRegistry.agentList[0]);
sameValue('the CEDS-shaped manifest publishes', cedsWorld.uriContract.publishManifest({ ...publishArgs, manifestRefId: cedsManifestRefId, publicLabel: 'ceds-listing', memberList: cedsMemberList, frozenVectorList: [], decisionSchemaBlockList: [], manifestRecord: { ...toyManifestRecord, refId: cedsManifestRefId }, recordedNodeCount: 3, recordedEdgeCount: 0 }).alreadyPresent, false);
cedsWorld.uriContract.close();
const cedsReader = uriContractLib.uriContractReaderFor({ uriContractFilePath: cedsWorld.uriContractFilePath });
sameValue('9 manifestStandardListFor: CEDS counts its ONE element with an element address, not its three nodes', callOf(cedsReader.uriContractReader.manifestStandardListFor, { manifestRefId: cedsManifestRefId }).answer.standardList.map((oneStandard) => [oneStandard.standardName, oneStandard.elementCount]), [['CEDS', 1]]);
sameValue('10 manifestElementListFor: CEDS lists only its terms element; the meaning-shaped node and rdf:Property are not listed', callOf(cedsReader.uriContractReader.manifestElementListFor, { manifestRefId: cedsManifestRefId }, { standardName: 'CEDS', standardVersion: '14.0.0.0', pageNumber: 1, pageSize: 10 }).answer, { totalCount: 1, elementList: [{ elementStableId: CEDS_TERM_STABLE_ID, role: null }] });
sameValue('…a standard this manifest does not hold still answers null', callOf(cedsReader.uriContractReader.manifestElementListFor, { manifestRefId: cedsManifestRefId }, { standardName: 'Toy', standardVersion: '1', pageNumber: 1, pageSize: 10 }).answer, null);
cedsReader.uriContract.close();

// =====================================================================
harness.section('appendManifestStatusChange: a published manifest\'s status is a NEW history row; the effective status is the latest');
// =====================================================================
const statusChangeArgs = { manifestRefId, registrationStatus: 'Standard', changedAt: '2026-10-30T00:00:00Z', changedBy: ORGANISATION_IRI, note: 'endorsed after review' };
const appendStatusOf = (overrideArgs) => (typeof manifestWorld.uriContract.appendManifestStatusChange === 'function' ? manifestWorld.uriContract.appendManifestStatusChange({ ...statusChangeArgs, ...overrideArgs }) : { error: 'appendManifestStatusChange is not a writer of uriContract' });
const firstStatusRowBefore = rawHandleFor(manifestWorld.uriContractFilePath).prepare('SELECT * FROM manifestStatusChanges ORDER BY rowId LIMIT 1').get();
harness.match('a manifest that is not published is refused', appendStatusOf({ manifestRefId: 'f'.repeat(64) }).error, /manifest f{64} is not published/);
harness.match('a status outside registrationStatusList is refused', appendStatusOf({ registrationStatus: 'Gold' }).error, /registrationStatus "Gold" is not an ISO\/IEC 11179-6 lifecycle status/);
harness.match('a missing changedBy is refused (no default)', appendStatusOf({ changedBy: undefined }).error, /changedBy .* is required/);
harness.match('a changedBy that is not an agent of uriContract is refused', appendStatusOf({ changedBy: 'https://w3id.org/EDUcore/agent/u-9999' }).error, /is not in uriContract's agents/);
harness.match('a missing or malformed changedAt is refused (no default)', appendStatusOf({ changedAt: '30 Oct' }).error, /changedAt .* must be an ISO UTC time/);
harness.match('the status the manifest already has is refused (a history row records a CHANGE)', appendStatusOf({ registrationStatus: 'Candidate' }).error, /'Candidate' is already the effective status/);
const appendedStatus = appendStatusOf({});
harness.ok('one append writes one row and answers its rowId', appendedStatus.error === undefined && Number.isInteger(appendedStatus.rowId), appendedStatus.error);
const promotedManifest = manifestWorld.uriContract.publishedManifestFor({ manifestRefId }).publishedManifest;
sameValue('the effective status reads the LATEST row; the history is Candidate then Standard, with its note', [promotedManifest.effectiveRegistrationStatus, promotedManifest.statusChangeList.map((oneRow) => [oneRow.registrationStatus, oneRow.changedAt, oneRow.changedByAgentIri, oneRow.note])], ['Standard', [['Candidate', '2026-10-26T00:00:00Z', ORGANISATION_IRI, null], ['Standard', '2026-10-30T00:00:00Z', ORGANISATION_IRI, 'endorsed after review']]]);
sameValue('…the first row is untouched (appended, never updated)', rawHandleFor(manifestWorld.uriContractFilePath).prepare('SELECT * FROM manifestStatusChanges ORDER BY rowId LIMIT 1').get(), firstStatusRowBefore);
sameValue('…the registration authority is uriContractRules.json\'s', promotedManifest.statusChangeList[1].registrationAuthority, uriContractLib.URI_CONTRACT_RULES.registrationAuthorityIri);
const promotedReader = uriContractLib.uriContractReaderFor({ uriContractFilePath: manifestWorld.uriContractFilePath });
sameValue('the resolver\'s readers show the latest status (publishedManifestFor, the manifest list)', [answerOf(promotedReader.uriContractReader.publishedManifestFor, { manifestRefId }).answer.latestStatus, callOf(promotedReader.uriContractReader.publishedManifestListFor, { pageNumber: 1, pageSize: 10 }).answer.manifestList[0].latestStatus], [{ registrationStatus: 'Standard', changedAt: '2026-10-30T00:00:00Z' }, { registrationStatus: 'Standard', changedAt: '2026-10-30T00:00:00Z' }]);
sameValue('manifestInventoryFor carries the latest status AND the status history', [callOf(promotedReader.uriContractReader.manifestInventoryFor, { manifestRefId }).answer.latestStatus, callOf(promotedReader.uriContractReader.manifestInventoryFor, { manifestRefId }).answer.statusHistory], [{ registrationStatus: 'Standard', changedAt: '2026-10-30T00:00:00Z' }, [{ registrationStatus: 'Candidate', changedAt: '2026-10-26T00:00:00Z', changedBy: ORGANISATION_IRI, note: null }, { registrationStatus: 'Standard', changedAt: '2026-10-30T00:00:00Z', changedBy: ORGANISATION_IRI, note: 'endorsed after review' }]]);
sameValue('the derived tables still verify after the append', promotedReader.uriContract.verifyDerivedIndexes().differenceList, []);
promotedReader.uriContract.close();
const manifestPath = manifestWorld.uriContractFilePath;
manifestWorld.uriContract.close();
plantCorruption(manifestPath, 'UPDATE schemaBlocks SET text = ? WHERE refId = ?', [`${baseText}x`, sha256Hex(baseText)]);
plantCorruption(manifestPath, 'UPDATE publishedManifestMembers SET position = 7 WHERE position = 3', []);
plantCorruption(manifestPath, 'UPDATE frozenVectors SET vectorHash = ? WHERE vectorId = ?', ['c'.repeat(64), toyVector.vectorId]);
const corruptedManifest = uriContractLib.openUriContractFile({ uriContractFilePath: manifestPath, accessMode: 'read' }).uriContract;
harness.match('a schema block whose text no longer hashes to its refId is refused on read', corruptedManifest.schemaBlockFor(sha256Hex(baseText)).error, /fails verify-on-read/);
harness.match('a manifest whose membership no longer hashes to its refId is refused on read', corruptedManifest.publishedManifestFor({ manifestRefId }).error, /fails verify-on-read \(its members hash to/);
harness.match('a frozen vector whose bytes no longer hash to its vectorHash is refused on read', corruptedManifest.frozenVectorFor(toyVector.vectorId).error, /fails verify-on-read: payload/);
corruptedManifest.close();
const derivedWorld = seededContract();
harness.equal('a second world publishes the manifest', derivedWorld.uriContract.publishManifest(publishArgs).alreadyPresent, false);
derivedWorld.uriContract.close();
plantCorruption(derivedWorld.uriContractFilePath, "UPDATE derivedElementIndex SET definitionText = 'tampered' WHERE elementStableId = 'toy:a' AND schemaBlockRefId = ?", [sha256Hex(baseText)]);
const derivedReopened = uriContractLib.openUriContractFile({ uriContractFilePath: derivedWorld.uriContractFilePath, accessMode: 'publish', writerActionName: 'publishManifest' }).uriContract;
sameValue('TWIN: a tampered derived row is reported by the verification, naming its source and table', derivedReopened.verifyDerivedIndexes().differenceList, [`schemaBlock ${sha256Hex(baseText)}: derivedElementIndex rows differ from a recomputation`]);
harness.match('…and -rebuildUriContractIndexes refuses rather than repairs it', derivedReopened.fillAbsentDerivedIndexes().error, /1 derived row set\(s\) differ from a recomputation/);
derivedReopened.close();

// ⟪assertionIndex-110226⟫ THE ASSERTION INDEX: written with its source, one transaction; a file older than the tables gains them additively
harness.section('THE ASSERTION INDEX (derived rows of decision schema blocks and curated versions)');
const indexWorld = seededContract();
harness.equal('a world seeds', indexWorld.seeded.error, undefined);
const indexRead = indexWorld.uriContract;
const curatedHash = sha256Hex(curatedSetText);
sameValue('a stored set is indexed with its block: its form, without opening its text', indexRead.decisionBlockFormFor(curatedHash).blockForm, { blockForm: 'setWithoutRecordId', subjectStandardName: null, subjectStandardVersion: null, edgeShapeFault: null, objectSourceVersionJson: '"1"' });
harness.equal('a block never published answers null, never an error', indexRead.decisionBlockFormFor('f'.repeat(64)).blockForm, null);
sameValue('a machine block whose matchBasis names no edge shape records that fault, with no rows', [indexRead.decisionBlockFormFor(judgedMemberBlockList[0].decisionBlockHash).blockForm.blockForm, /names no edge shape/.test(indexRead.decisionBlockFormFor(judgedMemberBlockList[0].decisionBlockHash).blockForm.edgeShapeFault)], ['machine', true]);
const elementRows = indexRead.elementAssertionRowListFor({ decisionBlockHash: curatedHash, subjectStableIdList: ['toy:a'] }).assertionRowList;
harness.equal('an element of the set answers its one row', elementRows.length, 1);
const curatedIdRow = rawHandleFor(indexWorld.uriContractFilePath).prepare('SELECT assertionId FROM derivedCuratedAssertionIds WHERE decisionBlockHash = ?').get(curatedHash);
harness.match('the curated version wrote the R-c\' id of its row', curatedIdRow.assertionId, new RegExp(`/assertion/${curatedHash}/`));
sameValue('…and the id answers that row, keyed by the version', indexRead.curatedAssertionRowFor({ decisionBlockHash: curatedHash, assertionIri: curatedIdRow.assertionId, layerKey: 'toyCurated', versionTag: 'r1' }).assertionRow.subjectStableId, 'toy:a');
harness.equal('…under another version it answers nothing', indexRead.curatedAssertionRowFor({ decisionBlockHash: curatedHash, assertionIri: curatedIdRow.assertionId, layerKey: 'toyCurated', versionTag: 'r9' }).assertionRow, null);
const machineBlockText = JSON.stringify({ header: { matchBasis: 'derived', sourceStandardName: 'Toy', sourceVersion: '1', hubName: 'ToyHub', hubVersion: '1' }, decisionRecordList: [{ subjectStableId: 'toy:b', predicate: 'exactMatch', objectStableId: 'https://w3id.org/EDUcore/ToyHub/hub/1/aaaa', resolution: 'judged', confidence: 0.9 }, { subjectStableId: 'toy:c', predicate: null, objectStableId: null, instanceStableIdList: ['toy:d', 'toy:d', 'toy:e'] }] });
const machineDerived = derivedIndexesLib.derivedRowsForDecisionBlock({ decisionBlockHash: sha256Hex(machineBlockText), frozenText: machineBlockText });
sameValue('a machine block yields a row per subject, abstentions included, a repeated instance once', machineDerived.assertionRowList.map((oneRow) => [oneRow.rowOrdinal, oneRow.subjectStableId, oneRow.assertionRecordJson !== null]), [[1, 'toy:b', true], [2, 'toy:d', false], [3, 'toy:e', false]]);
harness.match('a set row with no subject is refused by name', derivedIndexesLib.derivedRowsForDecisionBlock({ decisionBlockHash: 'a'.repeat(64), frozenText: 'object_id\nhub:x\n' }).error, /has no subject_id/);
harness.match('an unparseable machine block is refused by name', derivedIndexesLib.derivedRowsForDecisionBlock({ decisionBlockHash: 'a'.repeat(64), frozenText: '{not json' }).error, /is not JSON/);
const brokenBlockText = JSON.stringify({ header: { matchBasis: 'derived', sourceStandardName: 'Toy', sourceVersion: '1', hubName: 'ToyHub', hubVersion: '1' }, decisionRecordList: [{ predicate: 'exactMatch', objectStableId: 'https://w3id.org/EDUcore/ToyHub/hub/1/aaaa' }] });
harness.match('a machine record with no nameable subject is refused by name', derivedIndexesLib.derivedRowsForDecisionBlock({ decisionBlockHash: sha256Hex(brokenBlockText), frozenText: brokenBlockText }).error, /no assertion id for subject/);
const refusedBlockHash = sha256Hex(brokenBlockText);
const refusedAppend = indexRead.appendLayerVersion({ layer: judgeLayer, version: { ...waveTwo, administrationRecord: { ...waveTwo.administrationRecord, versionTag: 'refusedByIndex' }, memberBlockList: [{ pairKey: 'toyhub@1::toy9@1::toyBridge::inferred', decisionBlockHash: refusedBlockHash }], }, decisionSchemaBlockList: [{ pairKey: 'toyhub@1::toy9@1::toyBridge::inferred', producerKind: 'inferred', frozenText: brokenBlockText }] });
harness.ok('a block the index refuses refuses the whole publish', refusedAppend.error !== undefined, JSON.stringify(refusedAppend));
harness.equal('…and the block itself was rolled back with it (one transaction)', indexRead.decisionSchemaBlockTextFor(refusedBlockHash).frozenText, null);
indexRead.close();

// THE POINT OF THE INDEX IS THE PLAN: a block's rows sorted by rowOrdinal can be had by walking the primary sequence of the whole block, and
// SQLite's planner takes that walk unless it is told otherwise (measured on the real store: 15,619 rows read, 4 ms, per element)
const planWorld = seededContract();
const planHandle = rawHandleFor(planWorld.uriContractFilePath);
const planTextOf = (sqlText, parameterCount) => planHandle.prepare(`EXPLAIN QUERY PLAN ${sqlText}`).all(...Array.from({ length: parameterCount }, () => 'x')).map((oneStep) => oneStep.detail).join(' | ');
const elementPlanSql = uriContractLib.ASSERTION_INDEX_SQL_BY_NAME.elementAssertionRowList(1);
[['one assertion', uriContractLib.ASSERTION_INDEX_SQL_BY_NAME.assertionRow, 2, /derivedAssertionsByAssertion \(decisionBlockHash=\? AND assertionId=\?/], ['one curated assertion', uriContractLib.ASSERTION_INDEX_SQL_BY_NAME.curatedAssertionRow, 4, /derivedCuratedAssertionIdsByAssertion \(decisionBlockHash=\? AND assertionId=\? AND layerKey=\? AND versionTag=\?/], ["one element's rows", elementPlanSql, 2, /derivedAssertionsBySubject \(decisionBlockHash=\? AND subjectStableId=\?/], ['one abstaining row (F-8 R11-H4)', uriContractLib.ASSERTION_INDEX_SQL_BY_NAME.abstainingAssertionRow, 2, /derivedAssertionsByAssertion \(decisionBlockHash=\? AND assertionId=\?/], ['its abstention record (F-8 R11-H4)', uriContractLib.ASSERTION_INDEX_SQL_BY_NAME.abstentionRecord, 2, /sqlite_autoindex_derivedAbstentionRecords_1 \(decisionBlockHash=\? AND rowOrdinal=\?/]].forEach(([planLabel, sqlText, parameterCount, expectedPlan]) => harness.match(`${planLabel} seeks its own index, never walking the block`, planTextOf(sqlText, parameterCount), expectedPlan));
planHandle.close();
planWorld.uriContract.close();

const assertionTableNameList = ['derivedAssertionSources', 'derivedAssertionBlocks', 'derivedAssertions', 'derivedCuratedAssertionIds'];
const olderWorld = seededContract();
olderWorld.uriContract.close();
const olderHandle = rawHandleFor(olderWorld.uriContractFilePath);
assertionTableNameList.slice().reverse().forEach((tableName) => olderHandle.exec(`DROP TABLE ${tableName}`));
olderHandle.close();
const olderIdentityRowCount = () => { const handle = rawHandleFor(olderWorld.uriContractFilePath); const counted = handle.prepare('SELECT (SELECT COUNT(*) FROM decisionSchemaBlocks) + (SELECT COUNT(*) FROM layerVersions) + (SELECT COUNT(*) FROM derivedLayerVersionCounts) + (SELECT COUNT(*) FROM derivedIndexedSources) AS rowCount').get().rowCount; handle.close(); return counted; };
const countBeforeAddition = olderIdentityRowCount();
const olderRead = uriContractLib.openUriContractFile({ uriContractFilePath: olderWorld.uriContractFilePath, accessMode: 'read' });
harness.equal('a reader opens a file older than the tables: its identity rows are all it ever promised', olderRead.error, undefined);
harness.ok('…and reads them', olderRead.uriContract.loadRegistry().error === undefined);
harness.match('…what needs the index refuses, naming the action that adds it', olderRead.uriContract.decisionBlockFormFor(curatedHash).error, /predates the derived tables .*-rebuildUriContractIndexes adds and fills them/);
harness.match('…as does -rebuildUriContractIndexes --verifyOnly, which adds nothing', olderRead.uriContract.verifyDerivedIndexes().error, /predates the derived tables/);
olderRead.uriContract.close();
harness.match('a publish action is refused: it would leave a source unindexed', uriContractLib.openUriContractFile({ uriContractFilePath: olderWorld.uriContractFilePath, accessMode: 'publish', writerActionName: 'publishManifest' }).error, /only derived tables are absent/);
const addedOpen = uriContractLib.openUriContractFile({ uriContractFilePath: olderWorld.uriContractFilePath, accessMode: 'publish', writerActionName: 'rebuildUriContractIndexes' });
harness.equal('the rebuild action adds the absent tables', addedOpen.error, undefined);
const firstFill = addedOpen.uriContract.fillAbsentDerivedIndexes();
harness.equal('…fills the blocks and the curated version never indexed', firstFill.filledSourceCount, 5);
sameValue('…and a second run verifies them, filling nothing', addedOpen.uriContract.fillAbsentDerivedIndexes().filledSourceCount, 0);
harness.equal('…with no difference to report', addedOpen.uriContract.verifyDerivedIndexes().differenceList.length, 0);
addedOpen.uriContract.close();
harness.equal('…and no existing row was touched', olderIdentityRowCount(), countBeforeAddition);
assertionTableNameList.forEach((tableName) => {
	const handle = rawHandleFor(olderWorld.uriContractFilePath);
	const triggerNameList = handle.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ? ORDER BY name").all(tableName).map((oneRow) => oneRow.name);
	handle.close();
	sameValue(`…and the added table ${tableName} carries its write-once triggers`, triggerNameList, [`${tableName}NoDelete`, `${tableName}NoUpdate`]);
});
const tamperedWorld = seededContract();
tamperedWorld.uriContract.close();
plantCorruption(tamperedWorld.uriContractFilePath, 'UPDATE derivedAssertions SET assertionRecordJson = ? WHERE decisionBlockHash = ?', ['{"tampered":true}', curatedHash]);
const tamperedOpen = uriContractLib.openUriContractFile({ uriContractFilePath: tamperedWorld.uriContractFilePath, accessMode: 'publish', writerActionName: 'rebuildUriContractIndexes' }).uriContract;
harness.match('TWIN: a tampered assertion row is reported, naming its source and table', tamperedOpen.verifyDerivedIndexes().differenceList.join('; '), new RegExp(`decisionBlock ${curatedHash}: derivedAssertions rows differ from a recomputation`));
harness.match('…and -rebuildUriContractIndexes refuses rather than repairs it', tamperedOpen.fillAbsentDerivedIndexes().error, /derived row set\(s\) differ from a recomputation/);
tamperedOpen.close();
const unparseableWorld = seededContract();
unparseableWorld.uriContract.close();
plantCorruption(unparseableWorld.uriContractFilePath, 'UPDATE derivedAssertions SET assertionRecordJson = ? WHERE decisionBlockHash = ?', ['{not json', curatedHash]);
plantCorruption(unparseableWorld.uriContractFilePath, 'UPDATE derivedAssertionBlocks SET objectSourceVersionJson = ? WHERE decisionBlockHash = ?', ['{not json', curatedHash]);
const unparseableOpen = uriContractLib.openUriContractFile({ uriContractFilePath: unparseableWorld.uriContractFilePath, accessMode: 'read' }).uriContract;
harness.match('a stored row that no longer parses answers an error by name, never a thrown exception', unparseableOpen.elementAssertionRowListFor({ decisionBlockHash: curatedHash, subjectStableIdList: ['toy:a'] }).error, /assertion index row .* does not read/);
harness.match('…and a stored form row likewise', unparseableOpen.decisionBlockFormFor(curatedHash).error, /assertion index row .* does not read/);
unparseableOpen.close();
const curatedTamperedWorld = seededContract();
curatedTamperedWorld.uriContract.close();
plantCorruption(curatedTamperedWorld.uriContractFilePath, 'UPDATE derivedCuratedAssertionIds SET assertionId = ? WHERE decisionBlockHash = ?', ['tampered', curatedHash]);
const curatedTamperedOpen = uriContractLib.openUriContractFile({ uriContractFilePath: curatedTamperedWorld.uriContractFilePath, accessMode: 'read' }).uriContract;
harness.match('TWIN: a tampered version-keyed id is reported, naming the version', curatedTamperedOpen.verifyDerivedIndexes().differenceList.join('; '), /curatedVersion toyCurated\/r1: derivedCuratedAssertionIds rows differ/);
curatedTamperedOpen.close();

// =====================================================================
harness.section('F-8 R11-H4 (TQ D8b): an abstention\'s issued address has its record; an older store GAINS it and changes nothing');
// =====================================================================
const abstentionsOf = (decisionBlockHash, frozenText) => (typeof derivedIndexesLib.derivedRowsForDecisionBlockAbstentions === 'function' ? derivedIndexesLib.derivedRowsForDecisionBlockAbstentions({ decisionBlockHash, frozenText }) : { error: 'derivedRowsForDecisionBlockAbstentions is absent' });
const machineAbstentions = abstentionsOf(sha256Hex(machineBlockText), machineBlockText);
sameValue('a machine block yields an abstention row per abstaining subject, at its assertion row\'s rowOrdinal', (machineAbstentions.abstentionRowList || []).map((oneRow) => [oneRow.rowOrdinal, JSON.parse(oneRow.abstentionRecordJson).subjectStableId]), [[2, 'toy:d'], [3, 'toy:e']]);
sameValue('…while derivedRowsForDecisionBlock answers exactly what every indexed store already holds (no new field)', Object.keys(machineDerived).sort(), ['assertionRowList', 'blockFormRow']);
sameValue('a set yields no abstention rows (its rows are their own records)', abstentionsOf(curatedHash, curatedSetText).abstentionRowList, []);
const abstentionWorldOf = () => {
	const world = seededContract();
	const appended = world.uriContract.appendLayerVersion({ layer: judgeLayer, version: abstentionVersion, decisionSchemaBlockList: [{ pairKey: abstentionMemberList[0].pairKey, producerKind: 'inferred', frozenText: abstentionBlockText }] });
	world.uriContract.close();
	return { ...world, appended };
};
const abstentionWorld = abstentionWorldOf();
harness.equal('a judge version carrying abstentions publishes', abstentionWorld.appended.error, undefined);
const abstentionIdOf = (filePath, subjectStableId) => { const handle = rawHandleFor(filePath); const found = handle.prepare('SELECT assertionId FROM derivedAssertions WHERE decisionBlockHash = ? AND subjectStableId = ?').get(abstentionBlockHash, subjectStableId); handle.close(); return found === undefined ? null : found.assertionId; };
const judgedAbstentionId = abstentionIdOf(abstentionWorld.uriContractFilePath, 'toy:c');
const mappedId = abstentionIdOf(abstentionWorld.uriContractFilePath, 'toy:b');
const abstentionReader = uriContractLib.uriContractReaderFor({ uriContractFilePath: abstentionWorld.uriContractFilePath });
const abstentionCore = abstentionReader.uriContract || { abstentionRowFor: () => ({ error: abstentionReader.error }) };
const readAbstention = (assertionIri) => (typeof abstentionCore.abstentionRowFor === 'function' ? abstentionCore.abstentionRowFor({ decisionBlockHash: abstentionBlockHash, assertionIri }) : { error: 'abstentionRowFor is absent' });
const judgedAbstention = readAbstention(judgedAbstentionId);
sameValue('the judged abstention\'s issued id reads its record: its own judge, its classification, its block\'s producer', judgedAbstention.abstentionRow ? [judgedAbstention.abstentionRow.subjectStableId, judgedAbstention.abstentionRow.abstentionRecord.classification, judgedAbstention.abstentionRow.abstentionRecord.judge, judgedAbstention.abstentionRow.abstentionRecord.producerKind] : judgedAbstention, ['toy:c', 'judged', { judgeModel: ABSTENTION_JUDGE_MODEL, category: 'none', choice: 'NONE', rationale: 'no candidate fits toy:c' }, 'inferred']);
sameValue('the orphan\'s id reads its record: no judge, and the reason', (() => { const read = readAbstention(abstentionIdOf(abstentionWorld.uriContractFilePath, 'toy:z')); return read.abstentionRow ? [read.abstentionRow.abstentionRecord.classification, read.abstentionRow.abstentionRecord.reason, read.abstentionRow.abstentionRecord.judge] : read; })(), ['orphan', 'noCandidate', null]);
sameValue('a mapped edge\'s id is no abstention', readAbstention(mappedId).abstentionRow, null);
sameValue('…and the abstention\'s id is still no edge (assertionRowFor is unchanged)', abstentionCore.assertionRowFor({ decisionBlockHash: abstentionBlockHash, assertionIri: judgedAbstentionId }).assertionRow, null);
const publicationRead = typeof abstentionCore.relations.decisionBlockPublicationFor === 'function' ? abstentionCore.relations.decisionBlockPublicationFor(abstentionBlockHash).answer : 'decisionBlockPublicationFor is absent';
sameValue('20 decisionBlockPublicationFor: the earliest layer version publishing the block, its PUBLICATION date', publicationRead, { publishedAt: '2026-10-07T00:00:00Z', publishedAtSource: 'layerVersion', layerKey: 'toyJudge', versionTag: 'abstain1', manifestRefId: null, publicLabel: null });
sameValue('20 decisionBlockPublicationFor: a block nothing published answers null', typeof abstentionCore.relations.decisionBlockPublicationFor === 'function' ? abstentionCore.relations.decisionBlockPublicationFor('f'.repeat(64)).answer : 'absent', null);
harness.equal('the derived tables verify with the abstention sources, no difference', abstentionCore.verifyDerivedIndexes().differenceList.length, 0);
abstentionCore.close();

// AN OLDER STORE (production's, indexed before these tables): the rebuild ADDS and FILLS them, and every other row of every table is byte-identical
const ABSTENTION_TABLE_NAME_LIST = ['derivedAbstentionSources', 'derivedAbstentionRecords'];
const olderAbstentionWorld = abstentionWorldOf();
const abstentionFreeHandle = rawHandleFor(olderAbstentionWorld.uriContractFilePath);
ABSTENTION_TABLE_NAME_LIST.slice().reverse().forEach((tableName) => abstentionFreeHandle.exec(`DROP TABLE IF EXISTS ${tableName}`));
abstentionFreeHandle.close();
// tableDumpText — every row of every table but the two new ones, in a stated order, as text: the byte-identity proof
const tableDumpText = (filePath) => {
	const handle = rawHandleFor(filePath);
	const tableNameList = handle.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((oneRow) => oneRow.name).filter((tableName) => ABSTENTION_TABLE_NAME_LIST.indexOf(tableName) === -1);
	const dumpText = tableNameList.map((tableName) => `${tableName}\n${handle.prepare(`SELECT * FROM ${tableName} ORDER BY rowid`).all().map((oneRow) => JSON.stringify(oneRow, (fieldName, fieldValue) => (Buffer.isBuffer(fieldValue) ? fieldValue.toString('hex') : fieldValue))).join('\n')}`).join('\n');
	handle.close();
	return { tableCount: tableNameList.length, dumpHash: sha256Hex(dumpText) };
};
const dumpBeforeRebuild = tableDumpText(olderAbstentionWorld.uriContractFilePath);
const olderAbstentionRead = uriContractLib.openUriContractFile({ uriContractFilePath: olderAbstentionWorld.uriContractFilePath, accessMode: 'read' }).uriContract;
sameValue('a reader of the older store still answers an assertion block\'s form (only what reads the new tables refuses)', olderAbstentionRead.decisionBlockFormFor(abstentionBlockHash).blockForm && olderAbstentionRead.decisionBlockFormFor(abstentionBlockHash).blockForm.blockForm, 'machine');
harness.match('…while an abstention read refuses by name, naming the rebuild', (olderAbstentionRead.abstentionRowFor ? olderAbstentionRead.abstentionRowFor({ decisionBlockHash: abstentionBlockHash, assertionIri: judgedAbstentionId }) : { error: '' }).error, /predates the derived tables derivedAbstentionSources, derivedAbstentionRecords.*-rebuildUriContractIndexes adds and fills them/);
sameValue('…and an id that is no abstention still answers null there (a miss stays a 404, never a refusal)', olderAbstentionRead.abstentionRowFor ? olderAbstentionRead.abstentionRowFor({ decisionBlockHash: abstentionBlockHash, assertionIri: mappedId }) : 'absent', { abstentionRow: null });
olderAbstentionRead.close();
const rebuildOpen = uriContractLib.openUriContractFile({ uriContractFilePath: olderAbstentionWorld.uriContractFilePath, accessMode: 'publish', writerActionName: 'rebuildUriContractIndexes' });
harness.equal('-rebuildUriContractIndexes opens the older store and adds the two tables', rebuildOpen.error, undefined);
const abstentionFill = rebuildOpen.uriContract.fillAbsentDerivedIndexes();
const decisionBlockCountOf = (filePath) => { const handle = rawHandleFor(filePath); const counted = handle.prepare('SELECT COUNT(*) AS rowCount FROM decisionSchemaBlocks').get().rowCount; handle.close(); return counted; };
sameValue('…it verifies every existing source (no difference) and fills exactly one abstention source per decision block', [abstentionFill.error, abstentionFill.differenceList, abstentionFill.filledSourceCount], [undefined, [], decisionBlockCountOf(olderAbstentionWorld.uriContractFilePath)]);
harness.equal('…a second run fills nothing', rebuildOpen.uriContract.fillAbsentDerivedIndexes().filledSourceCount, 0);
sameValue('…and the filled rows are the ones a fresh publish writes', rebuildOpen.uriContract.abstentionRowFor({ decisionBlockHash: abstentionBlockHash, assertionIri: judgedAbstentionId }).abstentionRow.abstentionRecord, judgedAbstention.abstentionRow ? judgedAbstention.abstentionRow.abstentionRecord : 'no fresh record');
rebuildOpen.uriContract.close();
sameValue('EVERY OTHER TABLE IS BYTE-IDENTICAL before and after the rebuild (every row, every column)', tableDumpText(olderAbstentionWorld.uriContractFilePath), dumpBeforeRebuild);
ABSTENTION_TABLE_NAME_LIST.forEach((tableName) => {
	const handle = rawHandleFor(olderAbstentionWorld.uriContractFilePath);
	const triggerNameList = handle.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ? ORDER BY name").all(tableName).map((oneRow) => oneRow.name);
	handle.close();
	sameValue(`…and the added table ${tableName} carries its write-once triggers`, triggerNameList, [`${tableName}NoDelete`, `${tableName}NoUpdate`]);
});
const tamperedAbstentionWorld = abstentionWorldOf();
plantCorruption(tamperedAbstentionWorld.uriContractFilePath, 'UPDATE derivedAbstentionRecords SET abstentionRecordJson = ? WHERE decisionBlockHash = ?', ['{"tampered":true}', abstentionBlockHash]);
const tamperedAbstentionOpen = uriContractLib.openUriContractFile({ uriContractFilePath: tamperedAbstentionWorld.uriContractFilePath, accessMode: 'read' }).uriContract;
harness.match('TWIN: a tampered abstention record is reported by the verification, naming its source and table', tamperedAbstentionOpen.verifyDerivedIndexes().differenceList.join('; '), new RegExp(`decisionBlockAbstentions ${abstentionBlockHash}: derivedAbstentionRecords rows differ from a recomputation`));
tamperedAbstentionOpen.close();

// =====================================================================
harness.section('hubGeneration phase 0 (WORLDLY_CARAFE ruling (2)): the declared-correspondence answer index; an older store GAINS it and changes nothing');
// =====================================================================
// the pair members' standard names, as uriContract.js reads them from derivedElementIndex (key and version) for each relationship block
const TOY_STANDARD_NAME_BY_STANDARD_KEY = Object.freeze({ toy: 'Toy', toyhub: 'ToyHub' });
const declaredRowsOf = (schemaBlock, standardNameByStandardKey = TOY_STANDARD_NAME_BY_STANDARD_KEY) => (typeof derivedIndexesLib.derivedRowsForSchemaBlockDeclaredCorrespondences === 'function' ? derivedIndexesLib.derivedRowsForSchemaBlockDeclaredCorrespondences(schemaBlock, { standardNameByStandardKey }) : { error: 'derivedRowsForSchemaBlockDeclaredCorrespondences is absent' });
const relationshipSchemaBlock = memberList[3].schemaBlock;
sameValue('a relationship block yields one row per DECLARED_CORRESPONDENCE onto a forged node, its facts verbatim', declaredRowsOf(relationshipSchemaBlock).declaredCorrespondenceRowList, [{ schemaBlockRefId: relationshipSchemaBlock.refId, subjectStableId: 'toy:b', subjectStandardName: 'Toy', subjectStandardVersion: '1', targetStableId: TOY_FORGED_TARGET_STABLE_ID, targetStandardName: 'ToyHub', targetStandardVersion: '1.0', sourcePredicate: 'owl:sameAs', matchBasis: 'declaredNodeIdentity', decisionBlockHash: null }]);
const meaningDeclaredText = replayBlock.serializeBlock({ header: { blockType: 'relationship', pairA: 'toyhub', pairAVersion: '1.0', pairB: 'toy', pairBVersion: '1', producer: 'authored' }, nodes: [], edges: [{ type: 'DECLARED_CORRESPONDENCE', fromRef: { source: 'Toy', id: 'toy:a' }, toRef: { source: 'ToyHub', id: TOY_MEANING_IRI }, properties: { sourcePredicate: ['skos:exactMatch'], matchBasis: ['declared'] } }] });
sameValue('…a DECLARED_CORRESPONDENCE onto a MEANING card yields none (it is an answer edge, derivedAnswerEdges holds it)', declaredRowsOf({ refId: sha256Hex(meaningDeclaredText), text: meaningDeclaredText }).declaredCorrespondenceRowList, []);
sameValue('…a base block yields none', declaredRowsOf(memberList[0].schemaBlock).declaredCorrespondenceRowList, []);
// ⟪phase 0 follow-up, WORLDLY_CARAFE ruling 2026-12-04⟫ the subject's pair member is found by its STANDARD NAME, never by its stableId's
// prefix: CTDL-family stableIds are CURIEs (financialAid:, ceterms:, ceasn:) whose prefix is no standard key. Measured on the record of
// record before this fix: CTDL->CEDS 53 rows and CTDLASN->CTDL 4 rows written with subjectStandardVersion NULL, unreachable by relation 21.
const curieDeclaredBlockFor = ({ pairA, pairAVersion, pairB, pairBVersion, fromRef, toRef }) => {
	const text = replayBlock.serializeBlock({ header: { blockType: 'relationship', pairA, pairAVersion, pairB, pairBVersion, producer: 'authored' }, nodes: [], edges: [{ type: 'DECLARED_CORRESPONDENCE', fromRef, toRef, properties: { sourcePredicate: ['owl:equivalentClass'], matchBasis: ['declared'] } }] });
	return { refId: sha256Hex(text), text };
};
const CTDL_FAMILY_NAME_BY_STANDARD_KEY = Object.freeze({ ceds: 'CEDS', ctdl: 'CTDL', ctdlasn: 'CTDLASN' });
const ctdlCurieBlock = curieDeclaredBlockFor({ pairA: 'ceds', pairAVersion: '14.0.0.0', pairB: 'ctdl', pairBVersion: 'Release 20260927', fromRef: { source: 'CTDL', id: 'financialAid:AcademicAssistantship' }, toRef: { source: 'CEDS', id: 'https://w3id.org/CEDStandards/terms/NI000113115284' } });
sameValue('a CTDL subject whose stableId is a CURIE (financialAid:) takes ITS pair member\'s version, and the target the other\'s', declaredRowsOf(ctdlCurieBlock, CTDL_FAMILY_NAME_BY_STANDARD_KEY).declaredCorrespondenceRowList, [{ schemaBlockRefId: ctdlCurieBlock.refId, subjectStableId: 'financialAid:AcademicAssistantship', subjectStandardName: 'CTDL', subjectStandardVersion: 'Release 20260927', targetStableId: 'https://w3id.org/CEDStandards/terms/NI000113115284', targetStandardName: 'CEDS', targetStandardVersion: '14.0.0.0', sourcePredicate: 'owl:equivalentClass', matchBasis: 'declared', decisionBlockHash: null }]);
const ctdlasnCurieBlock = curieDeclaredBlockFor({ pairA: 'ctdl', pairAVersion: 'Release 20260927', pairB: 'ctdlasn', pairBVersion: '20260626', fromRef: { source: 'CTDLASN', id: 'ceasn:CompetencyFramework' }, toRef: { source: 'CTDL', id: 'ceterms:CredentialFramework' } });
sameValue('…a CTDLASN subject (ceasn:) declared onto CTDL (ceterms:): both versions from the right pair member', declaredRowsOf(ctdlasnCurieBlock, CTDL_FAMILY_NAME_BY_STANDARD_KEY).declaredCorrespondenceRowList.map((oneRow) => [oneRow.subjectStandardName, oneRow.subjectStandardVersion, oneRow.targetStandardName, oneRow.targetStandardVersion]), [['CTDLASN', '20260626', 'CTDL', 'Release 20260927']]);
harness.match('…a subject naming neither pair member\'s standard is refused by name', String(declaredRowsOf(curieDeclaredBlockFor({ pairA: 'ceds', pairAVersion: '14.0.0.0', pairB: 'ctdl', pairBVersion: 'Release 20260927', fromRef: { source: 'Nobody', id: 'nobody:x' }, toRef: { source: 'CEDS', id: 'https://w3id.org/CEDStandards/terms/P000001' } }), CTDL_FAMILY_NAME_BY_STANDARD_KEY).error), /subject standard 'Nobody' names neither pair member/);
harness.match('…a target naming the wrong standard is refused by name', String(declaredRowsOf(curieDeclaredBlockFor({ pairA: 'ceds', pairAVersion: '14.0.0.0', pairB: 'ctdl', pairBVersion: 'Release 20260927', fromRef: { source: 'CTDL', id: 'ceterms:name' }, toRef: { source: 'CTDLASN', id: 'ceasn:name' } }), CTDL_FAMILY_NAME_BY_STANDARD_KEY).error), /target standard 'CTDLASN' is not the other pair member/);
harness.match('…and a relationship block with a declared edge but no pair-member names is refused by name (never a silent NULL)', String(declaredRowsOf(ctdlCurieBlock, {}).error), /standardNameByStandardKey names no standard for pair member/);
sameValue('…and derivedRowsForSchemaBlock answers exactly what every indexed store already holds (no new field)', Object.keys(derivedIndexesLib.derivedRowsForSchemaBlock(relationshipSchemaBlock)).sort(), ['answerEdgeRowList', 'elementRowList', 'hubCardRowList']);

const DECLARED_CORRESPONDENCE_TABLE_NAME_LIST = ['derivedDeclaredCorrespondenceSources', 'derivedDeclaredCorrespondences'];
const declaredWorldOf = () => {
	const world = seededContract();
	const published = world.uriContract.publishManifest(publishArgs);
	world.uriContract.close();
	return { ...world, published };
};
const olderDeclaredWorld = declaredWorldOf();
harness.equal('a manifest with a declared identity publishes', olderDeclaredWorld.published.error, undefined);
const declaredFreeHandle = rawHandleFor(olderDeclaredWorld.uriContractFilePath);
DECLARED_CORRESPONDENCE_TABLE_NAME_LIST.slice().reverse().forEach((tableName) => declaredFreeHandle.exec(`DROP TABLE IF EXISTS ${tableName}`));
declaredFreeHandle.close();
const rawCountOf = (filePath, countSql) => {
	const handle = rawHandleFor(filePath);
	const rowCount = handle.prepare(countSql).get().rowCount;
	handle.close();
	return rowCount;
};
const declaredDumpText = (filePath) => {
	const handle = rawHandleFor(filePath);
	const tableNameList = handle.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((oneRow) => oneRow.name).filter((tableName) => DECLARED_CORRESPONDENCE_TABLE_NAME_LIST.indexOf(tableName) === -1);
	const dumpText = tableNameList.map((tableName) => `${tableName}\n${handle.prepare(`SELECT * FROM ${tableName} ORDER BY rowid`).all().map((oneRow) => JSON.stringify(oneRow, (fieldName, fieldValue) => (Buffer.isBuffer(fieldValue) ? fieldValue.toString('hex') : fieldValue))).join('\n')}`).join('\n');
	handle.close();
	return { tableCount: tableNameList.length, dumpHash: sha256Hex(dumpText) };
};
const declaredDumpBeforeRebuild = declaredDumpText(olderDeclaredWorld.uriContractFilePath);
const olderDeclaredReader = uriContractLib.uriContractReaderFor({ uriContractFilePath: olderDeclaredWorld.uriContractFilePath });
sameValue('a reader of the older store still answers an element (only what reads the new tables refuses)', callOf(olderDeclaredReader.uriContractReader.elementRecordFor, { standardName: 'Toy', standardVersion: '1', elementStableId: 'toy:b' }).answer.node.stableId, 'toy:b');
harness.match('…while the declared-correspondence read refuses by name, naming the rebuild', callOf(olderDeclaredReader.uriContractReader.declaredCorrespondenceListFor, { standardName: 'ToyHub', standardVersion: '1.0', elementStableId: TOY_FORGED_TARGET_STABLE_ID }).errorText, /predates the derived tables derivedDeclaredCorrespondenceSources, derivedDeclaredCorrespondences.*-rebuildUriContractIndexes/);
const olderIndexState = callOf(olderDeclaredReader.uriContractReader.declaredCorrespondenceIndexStateFor).answer;
sameValue('22 declaredCorrespondenceIndexStateFor: the older store says the index is absent, in relation 21\'s own refusal text, word for word', [olderIndexState.indexPresent, olderIndexState.refusalText], [false, callOf(olderDeclaredReader.uriContractReader.declaredCorrespondenceListFor, { standardName: 'ToyHub', standardVersion: '1.0', elementStableId: TOY_FORGED_TARGET_STABLE_ID }).errorText]);
sameValue('…and an assertion block\'s form still answers there', olderDeclaredReader.uriContract.decisionBlockFormFor(judgedMemberBlockList[0].decisionBlockHash).error, undefined);
olderDeclaredReader.uriContract.close();
const declaredRebuildOpen = uriContractLib.openUriContractFile({ uriContractFilePath: olderDeclaredWorld.uriContractFilePath, accessMode: 'publish', writerActionName: 'rebuildUriContractIndexes' });
harness.equal('-rebuildUriContractIndexes opens the older store and adds the two tables', declaredRebuildOpen.error, undefined);
const declaredFill = declaredRebuildOpen.uriContract.fillAbsentDerivedIndexes();
sameValue('…it verifies every existing source (no difference) and fills exactly one declared-correspondence source per schema block', [declaredFill.error, declaredFill.differenceList, declaredFill.filledSourceCount], [undefined, [], memberList.length]);
harness.equal('…a second run fills nothing', declaredRebuildOpen.uriContract.fillAbsentDerivedIndexes().filledSourceCount, 0);
harness.equal('…and NO filled row lacks a subject or target version (relation 21 matches on the version)', rawCountOf(olderDeclaredWorld.uriContractFilePath, 'SELECT COUNT(*) AS rowCount FROM derivedDeclaredCorrespondences WHERE subjectStandardVersion IS NULL OR targetStandardVersion IS NULL'), 0);
sameValue('…and the filled rows answer as a fresh publish does', declaredRebuildOpen.uriContract.relations.declaredCorrespondenceListFor({ standardName: 'ToyHub', standardVersion: '1.0', elementStableId: TOY_FORGED_TARGET_STABLE_ID }).answer.map((oneRow) => oneRow.subjectStableId), ['toy:b']);
sameValue('22 declaredCorrespondenceIndexStateFor: after the rebuild the index is present', declaredRebuildOpen.uriContract.relations.declaredCorrespondenceIndexStateFor().answer, { indexPresent: true });
declaredRebuildOpen.uriContract.close();
sameValue('EVERY OTHER TABLE IS BYTE-IDENTICAL before and after the rebuild (every row, every column)', declaredDumpText(olderDeclaredWorld.uriContractFilePath), declaredDumpBeforeRebuild);
DECLARED_CORRESPONDENCE_TABLE_NAME_LIST.forEach((tableName) => {
	const handle = rawHandleFor(olderDeclaredWorld.uriContractFilePath);
	const triggerNameList = handle.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ? ORDER BY name").all(tableName).map((oneRow) => oneRow.name);
	handle.close();
	sameValue(`…and the added table ${tableName} carries its write-once triggers`, triggerNameList, [`${tableName}NoDelete`, `${tableName}NoUpdate`]);
});
const tamperedDeclaredWorld = declaredWorldOf();
plantCorruption(tamperedDeclaredWorld.uriContractFilePath, 'UPDATE derivedDeclaredCorrespondences SET sourcePredicate = ? WHERE subjectStableId = ?', ['skos:closeMatch', 'toy:b']);
const tamperedDeclaredOpen = uriContractLib.openUriContractFile({ uriContractFilePath: tamperedDeclaredWorld.uriContractFilePath, accessMode: 'read' }).uriContract;
harness.match('TWIN: a tampered declared-correspondence row is reported by the verification, naming its source and table', tamperedDeclaredOpen.verifyDerivedIndexes().differenceList.join('; '), new RegExp(`schemaBlockDeclaredCorrespondences ${relationshipSchemaBlock.refId}: derivedDeclaredCorrespondences rows differ from a recomputation`));
tamperedDeclaredOpen.close();

// =====================================================================
harness.section('THE HERMETIC REPLAY COUNT (replay()\'s own deserialize and guards, then MERGE semantics)');
// =====================================================================

const blockTextListOf = (textList) => ({ memberCount: textList.length, blockTextAt: (position) => textList[position] });
const counted = replayCountLib.hermeticReplayCountFor(blockTextListOf([baseText, secondText]));
sameValue('two blocks: 3 distinct nodes, 2 distinct edges (one shared edge merges), 1 dangling', counted, { nodeCount: 3, edgeCount: 2, danglingEdgeCount: 1, blockCount: 2 });
harness.match('an unreadable member is refused by position', replayCountLib.hermeticReplayCountFor(blockTextListOf([baseText, '{"kind":"nonsense"}\n'])).error, /member 1 is not a readable schema block/);
const unlabeledText = replayBlock.serializeBlock({ header: headerFor('toy3'), nodes: [{ ...nodeFor('toy:z'), labels: ['ToyNode'] }], edges: [] });
harness.match('a member replay\'s guards refuse is refused (a node without :ForgedNode)', replayCountLib.hermeticReplayCountFor(blockTextListOf([unlabeledText])).error, /member 0: .*ForgedNode/);
harness.match('an empty manifest is refused', replayCountLib.hermeticReplayCountFor({ memberCount: 0, blockTextAt: () => '' }).error, /memberCount \(a positive whole number\)/);

fs.rmSync(scratchDirPath, { recursive: true, force: true });
harness.report();
