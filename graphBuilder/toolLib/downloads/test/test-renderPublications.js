'use strict';

// The mapping layers and hub cards of a made-up manifest, through renderPublications, for the paths manifest 783aef40
// does not reach: a judged subject fanned out to its instances, a held standard in a layer, and an absolute-address
// subject. The record_ids below were typed in from the OLD renderer (lib/layer-registry/layerPublication.js
// machineMemberRowsFor) run on the same records; nothing here computes them.

const { writeBlockText } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const { renderPublications } = require('../lib/publications/renderPublications');
const { parseSssomText } = require('../../../frameworkLib/sssom/parseSssomText');
const { machineMemberRowsOf } = require('../lib/publications/machineMemberRows');
const { recordIdCheckOf } = require('../lib/publications/recordIdCheck');
const { curatedSetTextOf } = require('../lib/publications/layerSetText');
const crypto = require('crypto');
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

// AN ABSOLUTE-ADDRESS SUBJECT. A standard with an element spelling gets its prefix and the old record_id. Its context is
// named for its member's standard (the old renderer keyed it by the prefix 'https' and refused the version); the term is
// the whole stableId. No layer of 783aef40 has such a subject.
const listedMade = machineMemberRowsOf({ member: { pairKey: 'madeuphub::madeuplisted@2.0', decisionBlockHash: listedBlockHash }, decisionBlock: listedDecisions, cardByStableId: { [cardAddressOf('sig2')]: { uri: cardAddressOf('sig2'), name: 'Code' } }, subjectLabelByStableId: {} });
checkEqual('an absolute subject is written by its spelling prefix, with the old record_id', listedMade.memberRows.rowList.map(({ row }) => [row.subject_id, row.record_id]), [
	[`${listedSpelling.curiePrefix}:P000001`, assertionOf(listedBlockHash, '38c040c46fb7e2aa38bf6e97b8d70902481c978203afb04c150f54add3b49d7c')],
]);
checkEqual('and expands to its element address', listedMade.memberRows.subjectExpansionByPrefix, { [listedSpelling.curiePrefix]: `https://w3id.org/EDUcore/${listedSpelling.standardName}/2.0/${listedSpelling.curiePrefix}:` });
const listedLayer = { ...layer, layerKey: 'listed', versionList: [{ ...layer.versionList[0], memberBlockList: [{ pairKey: 'madeuphub::madeuplisted@2.0', decisionBlockHash: listedBlockHash }] }] };
renderPublications({ stores: { ...stores, readLayerRegistry: (request, callback) => callback('', { layerList: [listedLayer] }) }, manifestId: 'madeUp', downloadRules: downloadRulesOf([]) }, (err, rendered = {}) => {
	checkEqual('its version renders', err, '');
	const contextFile = (rendered.fileList || []).find(({ relativePath }) => relativePath.includes('/context/'));
	checkEqual('its context is named for its standard, the term the whole stableId', contextFile ? [contextFile.relativePath, Object.keys(JSON.parse(contextFile.contentText)['@context'])[1]] : null, [
		'mappingLayers/layer/listed/v1/context/madeuplisted.jsonld',
		encodeURIComponent(`${listedSpelling.stableIdStart}P000001`),
	]);
});

// A STANDARD WHOSE IDS CARRY OTHER PREFIXES (as CTDL-ASN's carry asn:, ceasn: and skos:). The member's own pair says which
// standard its subjects belong to; the prefix does not. Its context is named for the standard, and each term is the whole
// stableId, so two prefixes with one local name give two terms.
const treeBlockHash = 'aa'.repeat(32);
decisionsByHash.set(treeBlockHash, {
	header: headerOf('MadeTrees'),
	decisionRecordList: [
		{ subjectStableId: 'oak:Leaf', objectStableId: cardAddressOf('sig1'), predicate: 'closeMatch', resolution: 'judged', confidence: 0.6, predicateAssertedBy: 'judge', judge },
		{ subjectStableId: 'elm:Leaf', objectStableId: cardAddressOf('sig2'), predicate: 'closeMatch', resolution: 'judged', confidence: 0.6, predicateAssertedBy: 'judge', judge },
		{ subjectStableId: 'skos:Leaf', objectStableId: cardAddressOf('sig1'), predicate: 'closeMatch', resolution: 'judged', confidence: 0.6, predicateAssertedBy: 'judge', judge },
	],
});
const treeLayer = { ...layer, layerKey: 'trees', versionList: [{ ...layer.versionList[0], memberBlockList: [{ pairKey: 'madeuphub::madeuptrees@2.0', decisionBlockHash: treeBlockHash }] }] };
renderPublications({ stores: { ...stores, readLayerRegistry: (request, callback) => callback('', { layerList: [treeLayer] }) }, manifestId: 'madeUp', downloadRules: downloadRulesOf([]) }, (err, rendered = {}) => {
	checkEqual('a standard whose ids carry other prefixes renders', err, '');
	const fileByPath = new Map((rendered.fileList || []).map(({ relativePath, contentText }) => [relativePath, contentText]));
	const contextText = fileByPath.get('mappingLayers/layer/trees/v1/context/madeuptrees.jsonld');
	checkEqual('its one context is named for its standard, a term for each stableId', contextText ? Object.keys(JSON.parse(contextText)['@context']) : null, ['@version', 'elm%3ALeaf', 'oak%3ALeaf', 'skos%3ALeaf']);
	// A subject prefix that SSSOM reserves (skos, here also the predicates') would rebind skos:closeMatch in the set's curie_map;
	// it is written qualified by its standard, and every record_id still recomputes from the row.
	const setText = fileByPath.get('mappingLayers/layer/trees/v1/set.sssom.tsv') || '';
	const parsedSet = parseSssomText(setText);
	checkEqual('a reserved subject prefix is qualified by its standard', (parsedSet.rowList || []).map((row) => row.subject_id).sort(), ['elm:Leaf', 'madeuptrees_skos:Leaf', 'oak:Leaf']);
	checkEqual('and skos keeps its SSSOM meaning (no curie_map entry)', setText.split('\n').filter((line) => line.startsWith('#  skos:')), []);
	checkEqual('every record_id of that set recomputes', recordIdCheckOf({ setText }), { checkedRowCount: 3 });
	checkEqual('each term names the interpretation under the standard', contextText ? JSON.parse(contextText)['@context']['oak%3ALeaf'] : null, { '@id': 'https://w3id.org/EDUcore/MadeTrees/2.0/oak:Leaf@trees/v1' });
	checkEqual('and no context is named for a prefix', [...fileByPath.keys()].filter((relativePath) => relativePath.includes('/context/')), ['mappingLayers/layer/trees/v1/context/madeuptrees.jsonld']);
});

const unlistedDecisions = { header: headerOf('MadeWeb'), decisionRecordList: [{ ...listedDecisions.decisionRecordList[0], subjectStableId: 'https://example.org/terms/colour' }] };
decisionsByHash.set('ee'.repeat(32), unlistedDecisions);
const unlistedLayer = { ...layer, layerKey: 'unlisted', versionList: [{ ...layer.versionList[0], memberBlockList: [{ pairKey: 'madeuphub::madeupweb@2.0', decisionBlockHash: 'ee'.repeat(32) }] }] };
renderPublications({ stores: { ...stores, readLayerRegistry: (request, callback) => callback('', { layerList: [unlistedLayer] }) }, manifestId: 'madeUp', downloadRules: downloadRulesOf([]) }, (err) => {
	checkIncludes('an absolute subject of a standard with no element spelling is refused, as the old renderer refused it', err, 'cannot stand in an address');
});

// A CURATED SET WHOSE SUBJECTS CARRY OTHER PREFIXES. Its row says its standard in subject_source (matched against the
// layer's sourceIri, as publishing matches it), not in the subject's prefix.
const curatedText = [
	'#curie_map:',
	'#  edc: "https://w3id.org/EDUcore/"',
	'#mapping_set_id: "https://w3id.org/EDUcore/layer/madeup-person/v1"',
	'#object_source_version: "1.0"',
	['subject_id', 'predicate_id', 'object_id', 'mapping_justification', 'author_id', 'subject_source', 'subject_source_version'].join('\t'),
	['oak:Leaf', 'skos:closeMatch', cardAddressOf('sig1'), 'semapv:ManualMappingCuration', 'https://w3id.org/EDUcore/agent/madeUpPerson', 'urn:educore:madeuptrees:', '2.0'].join('\t'),
	['skos:Leaf', 'skos:exactMatch', cardAddressOf('sig2'), 'semapv:ManualMappingCuration', 'https://w3id.org/EDUcore/agent/madeUpPerson', 'urn:educore:madeuptrees:', '2.0'].join('\t'),
	'',
].join('\n');
const curatedLayer = {
	layerKey: 'madeup-person',
	layerKind: 'human',
	displayName: 'Made-up person',
	standardList: [{ standardKey: 'madeuptrees', standardName: 'MadeTrees', sourceIri: 'urn:educore:madeuptrees:' }],
	hubList: [{ hubKey: 'madeuphub', hubName: 'MadeHub', sourceIri: 'urn:educore:hub:MadeHub:' }],
};
const curatedVersion = { versionTag: 'v1', contentId: crypto.createHash('sha256').update(curatedText, 'utf8').digest('hex'), contentIdBasis: 'sha256 of the set', registrationStatus: 'Candidate', publishedAt: '2026-12-17T00:00:00Z' };
const curatedMade = curatedSetTextOf({ layer: curatedLayer, version: curatedVersion, wholeSetText: curatedText, subjectLabelByStableId: {} });
checkEqual('a curated set whose subjects carry other prefixes renders', curatedMade.error, undefined);
checkEqual('its subjects stand under the standard their rows name', curatedMade.subjectStableIdListByStandardKey, { madeuptrees: ['oak:Leaf', 'skos:Leaf'] });
checkEqual('its reserved subject prefix is qualified', (parseSssomText(curatedMade.setText || '').rowList || []).map((row) => row.subject_id), ['oak:Leaf', 'madeuptrees_skos:Leaf']);
checkEqual('and every record_id recomputes', curatedMade.setText ? recordIdCheckOf({ setText: curatedMade.setText }) : null, { checkedRowCount: 2 });
const strayMade = curatedSetTextOf({ layer: curatedLayer, version: { ...curatedVersion, contentId: crypto.createHash('sha256').update(curatedText.replace(/urn:educore:madeuptrees:/g, 'urn:educore:elsewhere:'), 'utf8').digest('hex') }, wholeSetText: curatedText.replace(/urn:educore:madeuptrees:/g, 'urn:educore:elsewhere:'), subjectLabelByStableId: {} });
checkIncludes('a row naming a source the layer does not list is refused', strayMade.error, 'subject_source urn:educore:elsewhere:');

finish();
