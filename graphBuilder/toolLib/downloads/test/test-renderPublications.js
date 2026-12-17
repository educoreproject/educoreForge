'use strict';

// The mapping layers and hub cards of a made-up manifest, through renderPublications, for the paths manifest 783aef40
// does not reach: a judged subject fanned out to its instances, a held standard in a layer, and an absolute-address
// subject. The record_ids below were typed in from the OLD renderer (lib/layer-registry/layerPublication.js
// machineMemberRowsFor) run on the same records; nothing here computes them.

const { writeBlockText } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const { renderPublications } = require('../lib/publications/renderPublications');
const { parseSssomText } = require('../../../frameworkLib/sssom/parseSssomText');
const { machineMemberRowsOf } = require('../lib/publications/machineMemberRows');
const setRules = require('../lib/publications/layerSetRules.json');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const decisionBlockHash = 'ab'.repeat(32);
const listedBlockHash = 'cd'.repeat(32);
const listedSpelling = setRules.elementSpellingList[0];
const cardAddressOf = (signature) => `https://w3id.org/EDUcore/MadeHub/hub/1.0/${signature}`;
const assertionOf = (blockHash, digest) => `https://w3id.org/EDUcore/assertion/${blockHash}/${digest}`;

// --------------------------------------------------
// MADE-UP BLOCKS

const baseBlockOf = ({ standardKey, nodeList }) =>
	writeBlockText({
		header: { kind: 'header', blockType: 'standardBase', serializerVersion: '2', standardKey, version: '1', stableUriPropertyName: 'id', resolutionKey: 'id' },
		nodeList: nodeList.map(({ stableId, labelList = [], propertyByName }) => ({ stableId, sourceName: standardKey.toUpperCase(), role: 'DmeProperty', labels: ['ForgedNode', ...labelList], propertyByName })),
		edgeList: [],
		requiredSchemaBlockRefIdList: null,
	});

const cardOf = (signature, name) => ({
	stableId: cardAddressOf(signature),
	labelList: ['HubReference'],
	propertyByName: { uri: cardAddressOf(signature), name, hubName: 'MadeHub', hubVersion: '1.0', referenceTier: 'property', propertyKey: `mh:${signature}`, propertyName: name },
});
const hubBlock = baseBlockOf({ standardKey: 'madeuphub', nodeList: [cardOf('sig1', 'Colour'), cardOf('sig2', 'Code')] });
const farmBlock = baseBlockOf({
	standardKey: 'madeupfarms',
	nodeList: ['Barn.colour', 'Shed.colour', 'Barn.size'].map((localName) => ({ stableId: `madeupfarms:${localName}`, propertyByName: { name: `the ${localName}` } })),
});

const judge = { judgeModel: 'made-model', rendererVersion: 'r1', judgeSummary: { judgePickConfidence: 0.9, judgeTopProbability: 0.8, judgeRunnerUpMargin: 0.1 }, rationale: 'because' };
const headerOf = (sourceStandardName) => ({
	...{ producerKind: 'inferred', matchBasis: 'derived', sourceStandardName, sourceVersion: '2.0', hubName: 'MadeHub', hubVersion: '1.0' },
	...{ bridgeName: 'b', pluginVersion: '1', declarationDigest: 'd', judgeKind: 'k', frameworkFingerprint: 'f' },
});
const farmDecisions = {
	header: headerOf('MadeFarms'),
	decisionRecordList: [
		{ subjectStableId: 'madeupfarms:Barn.colour', instanceStableIdList: ['madeupfarms:Barn.colour', 'madeupfarms:Shed.colour'], objectStableId: cardAddressOf('sig1'), predicate: 'exactMatch', resolution: 'judged', confidence: 0.9, predicateAssertedBy: 'judge', judge },
		{ subjectStableId: 'madeupfarms:Barn.size', objectStableId: null, abstained: true, resolution: 'judged', judge },
	],
};
const listedDecisions = {
	header: headerOf(listedSpelling.standardName),
	decisionRecordList: [{ subjectStableId: `${listedSpelling.stableIdStart}P000001`, objectStableId: cardAddressOf('sig2'), predicate: 'closeMatch', resolution: 'judged', confidence: 0.7, predicateAssertedBy: 'judge', judge }],
};

const layer = {
	...{ layerKey: 'madeup-layer', layerKind: 'machine', displayName: 'Made-up layer', standardList: [], hubList: [], statusChangeList: [] },
	versionList: [
		{
			...{ versionTag: 'v1', contentId: 'ef'.repeat(32), contentIdBasis: 'sortedMemberBlockHashList', publishedAt: '2026-12-16T00:00:00Z' },
			...{ authorAgentIri: 'https://w3id.org/EDUcore/agent/madeUp', copiedFromLayerVersion: null, wholeSetBlock: null, registrationStatus: 'Candidate' },
			memberBlockList: [
				{ pairKey: 'madeuphub::madeupfarms@2.0', decisionBlockHash },
			],
		},
	],
};

const blockByRefId = new Map([hubBlock, farmBlock].map(({ block }) => [block.schemaBlockRefId, block.blockBuffer]));
const decisionsByHash = new Map([[decisionBlockHash, farmDecisions], [listedBlockHash, listedDecisions]]);
const stores = {
	getManifest: (request, callback) =>
		callback('', { memberList: [[hubBlock, 'madeuphub@1'], [farmBlock, 'madeupfarms@1']].map(([{ block }, subject]) => ({ schemaBlockRefId: block.schemaBlockRefId, blockType: 'standardBase', subject })) }),
	getBlock: ({ schemaBlockRefId }, callback) => callback('', { blockBuffer: blockByRefId.get(schemaBlockRefId) }),
	getDecisions: ({ decisionBlockHash: hash }, callback) => callback('', { decisionBuffer: Buffer.from(JSON.stringify(decisionsByHash.get(hash))) }),
	readLayerRegistry: (request, callback) => callback('', { layerList: [layer] }),
};

// madeupfarms is held: its source and graph are withheld, but its mappings are published (TQ Q38).
const downloadRulesOf = (heldStandardKeyList) => ({
	offeredStandardList: [{ standardKey: 'madeupfarms', subjectLabelPropertyName: 'name' }],
	licenceHoldList: heldStandardKeyList.map((standardKey) => ({ standardKey })),
});

const runOf = (heldStandardKeyList, check) => renderPublications({ stores, manifestId: 'madeUp', downloadRules: downloadRulesOf(heldStandardKeyList) }, check);

runOf(['madeupfarms'], (err, rendered = {}) => {
	checkEqual('a manifest with a held standard in a layer renders', err, '');
	const fileByPath = new Map((rendered.fileList || []).map(({ relativePath, contentText }) => [relativePath, contentText]));
	checkEqual('every file', [...fileByPath.keys()].sort(), [
		'hubCards/MadeHub/1.0/cards.csv',
		'hubCards/MadeHub/1.0/cards.jsonld',
		'mappingLayers/layer/madeup-layer/registry.sssom.yml',
		'mappingLayers/layer/madeup-layer/v1/context/madeupfarms.jsonld',
		'mappingLayers/layer/madeup-layer/v1/set.sssom.tsv',
		'mappingLayers/registry/layers.sssom.yml',
	]);
	const parsed = parseSssomText(fileByPath.get('mappingLayers/layer/madeup-layer/v1/set.sssom.tsv') || '');
	const cellsOf = (row) => [row.subject_id, row.subject_label, row.judged_subject_id, row.object_id, row.record_id];
	checkEqual('the rows: fanned out to each instance, then the abstention', (parsed.rowList || []).map(cellsOf), [
		['madeupfarms:Barn.colour', 'the Barn.colour', 'madeupfarms:Barn.colour', cardAddressOf('sig1'), assertionOf(decisionBlockHash, 'e62a9e3e7c9e706222de408ce18cd08b0fa8c5743b8302c55560cf42efe30ed3')],
		['madeupfarms:Shed.colour', 'the Shed.colour', 'madeupfarms:Barn.colour', cardAddressOf('sig1'), assertionOf(decisionBlockHash, 'a0ccb72fce40176d45f4e547adb33b6dacd979df65073c52b49f4cfb0d02f124')],
		['madeupfarms:Barn.size', 'the Barn.size', 'madeupfarms:Barn.size', 'sssom:NoTermFound', assertionOf(decisionBlockHash, '31709e4b2a234e1d15e5dadfe1d76160ee3456edabd6c56d2093db008c7a651d')],
	]);
	checkEqual('the set says it is not filtered', parsed.headerScalarOf ? parsed.headerScalarOf('public_filter') : null, 'none');
	checkIncludes('the held standard has its context', fileByPath.get('mappingLayers/layer/madeup-layer/v1/context/madeupfarms.jsonld'), '"Shed.colour"');
	checkEqual('the listing facts', rendered.layerVersionList, [{ layerKey: 'madeup-layer', versionTag: 'v1', layerTitle: 'Made-up layer', rowCount: 3, registrationStatus: 'Candidate', statusDate: '2026-12-16' }]);
});

runOf(['madeuphub'], (err) => {
	checkIncludes('a held hub\'s cards are refused', err, 'is held back');
});

// AN ABSOLUTE-ADDRESS SUBJECT. A standard with an element spelling gets its prefix and the old record_id; but its context is
// keyed by the stableId's own prefix ('https'), which names no standard, so the version is refused, as the old
// contextDocumentTextList refused it. No layer of 783aef40 has such a subject.
const listedMade = machineMemberRowsOf({ member: { pairKey: 'madeuphub::madeuplisted@2.0', decisionBlockHash: listedBlockHash }, decisionBlock: listedDecisions, cardByStableId: { [cardAddressOf('sig2')]: { uri: cardAddressOf('sig2'), name: 'Code' } }, subjectLabelByStableId: {} });
checkEqual('an absolute subject is written by its spelling prefix, with the old record_id', listedMade.memberRows.rowList.map(({ row }) => [row.subject_id, row.record_id]), [
	[`${listedSpelling.curiePrefix}:P000001`, assertionOf(listedBlockHash, '38c040c46fb7e2aa38bf6e97b8d70902481c978203afb04c150f54add3b49d7c')],
]);
checkEqual('and expands to its element address', listedMade.memberRows.subjectExpansionByPrefix, { [listedSpelling.curiePrefix]: `https://w3id.org/EDUcore/${listedSpelling.standardName}/2.0/${listedSpelling.curiePrefix}:` });
const listedLayer = { ...layer, layerKey: 'listed', versionList: [{ ...layer.versionList[0], memberBlockList: [{ pairKey: 'madeuphub::madeuplisted@2.0', decisionBlockHash: listedBlockHash }] }] };
renderPublications({ stores: { ...stores, readLayerRegistry: (request, callback) => callback('', { layerList: [listedLayer] }) }, manifestId: 'madeUp', downloadRules: downloadRulesOf([]) }, (err) => {
	checkIncludes('but its context is refused, as the old renderer refused it', err, 'the standard https has no name or version for its context');
});

const unlistedDecisions = { header: headerOf('MadeWeb'), decisionRecordList: [{ ...listedDecisions.decisionRecordList[0], subjectStableId: 'https://example.org/terms/colour' }] };
decisionsByHash.set('ee'.repeat(32), unlistedDecisions);
const unlistedLayer = { ...layer, layerKey: 'unlisted', versionList: [{ ...layer.versionList[0], memberBlockList: [{ pairKey: 'madeuphub::madeupweb@2.0', decisionBlockHash: 'ee'.repeat(32) }] }] };
renderPublications({ stores: { ...stores, readLayerRegistry: (request, callback) => callback('', { layerList: [unlistedLayer] }) }, manifestId: 'madeUp', downloadRules: downloadRulesOf([]) }, (err) => {
	checkIncludes('an absolute subject of a standard with no element spelling is refused, as the old renderer refused it', err, 'cannot stand in an address');
});

finish();
