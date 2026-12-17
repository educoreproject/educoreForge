'use strict';

// The derived rows of small made-up blocks. The real proof is the bench test checkDerivedRows
// (P3, P4), against hundreds of thousands of published rows; this keeps the odd cases in view.

const crypto = require('crypto');
const { schemaBlockRows, decisionBlockRows, layerVersionCountRows, curatedAssertionIdRows, countsOfDecisionText } = require('../lib/derivedRows/derivedRows');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { blockKindList } = require('../../../frameworkLib/validators/lib/blockKinds.json');
const { rowKindByBlockType } = require('../lib/derivedRows/derivedRowRules.json');

const textOf = (lineList) => Buffer.from(`${lineList.map((line) => JSON.stringify(line)).join('\n')}\n`);
const cardAddress = 'https://w3id.org/EDUcore/CEDStandards/hub/14.0.0.0/abc';

// --------------------------------------------------
// A BASE BLOCK

const baseBuffer = textOf([
	{ kind: 'header', blockType: 'standardBase', standardKey: 'toy', version: 2 },
	{ kind: 'node', ref: { source: 'TOY', id: 'toy:a' }, stableId: 'toy:a', properties: { description: ['first'], definition: [''], parentId: ['toy:root'] }, embedding: 'xx' },
	{ kind: 'node', ref: { source: 'TOY', id: cardAddress }, labels: ['HubReference'], stableId: cardAddress, properties: { referenceTier: ['value'], propertyDefinition: ['said of the property'], name: ['Card'] } },
	{ kind: 'node', ref: { source: 'TOY', id: 'https://w3id.org/EDUcore/CEDStandards/hub/hubDefinition/CEDS' }, labels: ['HubDefinition'], stableId: 'https://w3id.org/EDUcore/CEDStandards/hub/hubDefinition/CEDS' },
	{ kind: 'edge', type: 'HAS_PART', fromRef: { id: 'toy:a' }, toRef: { id: 'toy:b' }, properties: { note: { kind: 'node' } } },
]);
const base = schemaBlockRows({ schemaBlockRefId: 'b1', blockBuffer: baseBuffer });
checkEqual('a base block gives an element row for each node, and none for an edge that mentions a node', base.elementRowList.length, 3);
checkEqual(
	'every kind of block has a row in rowKindByBlockType',
	blockKindList.filter(({ blockType }) => rowKindByBlockType[blockType] === undefined),
	[],
);
checkIncludes(
	'a block of an unknown type is refused by name',
	schemaBlockRows({ schemaBlockRefId: 'b9', blockBuffer: textOf([{ kind: 'header', blockType: 'mystery' }]) }).error,
	'"mystery"',
);
checkEqual('the version is text, the first filled definition wins, the parent is kept', base.elementRowList[0], {
	schemaBlockRefId: 'b1',
	standardName: 'TOY',
	standardVersion: '2',
	standardKey: 'toy',
	elementStableId: 'toy:a',
	parentStableId: 'toy:root',
	definitionText: 'first',
	nodeJson: JSON.stringify({ ref: { source: 'TOY', id: 'toy:a' }, stableId: 'toy:a', properties: { description: ['first'], definition: [''], parentId: ['toy:root'] } }),
});
checkEqual('only the node labelled HubReference is a card', base.hubCardRowList.map(({ meaningIri }) => meaningIri), [cardAddress]);
checkEqual('a value card without its own definition answers its property\'s', base.hubCardRowList[0].definition, 'said of the property');

const unknownTierBuffer = textOf([
	{ kind: 'header', blockType: 'standardBase', standardKey: 'toy', version: 2 },
	{ kind: 'node', ref: { source: 'TOY' }, labels: ['HubReference'], stableId: cardAddress, properties: { referenceTier: ['domain'] } },
]);
checkIncludes('a card of an unlisted tier is refused by name', schemaBlockRows({ schemaBlockRefId: 'b2', blockBuffer: unknownTierBuffer }).error, '"domain"');

// --------------------------------------------------
// A RELATIONSHIP BLOCK

const answerEdge = { kind: 'edge', type: 'CLOSE_MATCH', fromRef: { source: 'TOY', id: 'toy:a' }, toRef: { source: 'CEDS', id: cardAddress }, properties: { decisionBlockHash: ['d1'] } };
const relatedEdge = { ...answerEdge, type: 'RELATED_MATCH', fromRef: { source: 'TOY', id: 'toy:c' }, properties: {} };
const declaredToMeaning = { ...answerEdge, type: 'DECLARED_CORRESPONDENCE', fromRef: { source: 'OTHER', id: 'nocolon' }, properties: { decisionBlockHash: [''] } };
const relationshipBuffer = textOf([
	{ kind: 'header', blockType: 'relationship', pairA: 'toy', pairAVersion: 2, pairB: 'other', pairBVersion: '1' },
	answerEdge,
	answerEdge,
	relatedEdge,
	declaredToMeaning,
	{ kind: 'edge', type: 'DECLARED_CORRESPONDENCE', fromRef: { source: 'OTHER', id: 'ceterms:x' }, toRef: { source: 'TOY', id: 'toy:a' }, properties: { sourcePredicate: ['skos:exactMatch'] } },
]);
const standardNameByStandardKey = { toy: 'TOY', other: 'OTHER' };
const relationship = schemaBlockRows({ schemaBlockRefId: 'r1', blockBuffer: relationshipBuffer, standardNameByStandardKey });
checkEqual('the same answer edge twice gives one row; a related match and a stated one to a meaning answer too', relationship.answerEdgeRowList.length, 3);
checkEqual(
	'a related match without a decision block, and a stated answer whose subject has no prefix',
	relationship.answerEdgeRowList.slice(1).map(({ relationType, subjectStandardVersion, decisionBlockHash }) => [relationType, subjectStandardVersion, decisionBlockHash]),
	[
		['RELATED_MATCH', '2', null],
		['DECLARED_CORRESPONDENCE', null, null],
	],
);
checkEqual('a stated correspondence to a meaning is an answer, not a stated correspondence row', relationship.declaredCorrespondenceRowList.length, 1);
const twoCitationsBuffer = textOf([
	{ kind: 'header', blockType: 'relationship', pairA: 'toy', pairAVersion: 2, pairB: 'other', pairBVersion: '1' },
	{ ...answerEdge, properties: { decisionBlockHash: ['d1', 'd2'] } },
]);
checkIncludes(
	'an edge citing two decision blocks is refused: a row holds one',
	schemaBlockRows({ schemaBlockRefId: 'r2', blockBuffer: twoCitationsBuffer, standardNameByStandardKey }).error,
	'block r2 line 2: cites 2 decision blocks',
);
checkEqual('the answer edge row', relationship.answerEdgeRowList[0], {
	schemaBlockRefId: 'r1',
	subjectStableId: 'toy:a',
	subjectStandardName: 'TOY',
	subjectStandardVersion: '2',
	meaningIri: cardAddress,
	hubSegment: 'CEDStandards',
	hubName: 'CEDS',
	hubVersion: '14.0.0.0',
	relationType: 'CLOSE_MATCH',
	decisionBlockHash: 'd1',
});
checkEqual(
	'a stated correspondence is matched to its pair member by name, not by its prefix',
	[relationship.declaredCorrespondenceRowList[0].subjectStandardVersion, relationship.declaredCorrespondenceRowList[0].targetStandardVersion],
	['1', '2'],
);
checkEqual('every cited decision block is found, an empty one too (publishing then refuses it as not held)', relationship.citedDecisionBlockHashList, ['d1', '']);
checkIncludes(
	'a stated correspondence with no known standard names is refused',
	schemaBlockRows({ schemaBlockRefId: 'r1', blockBuffer: relationshipBuffer }).error,
	'no standard name is known',
);

// --------------------------------------------------
// DECISION BLOCKS

const machineText = JSON.stringify({
	header: { sourceStandardName: 'TOY', sourceVersion: 2, hubName: 'CEDS', hubVersion: '14.0.0.0', matchBasis: 'derived', producerKind: 'inferred' },
	decisionRecordList: [
		{ subjectStableId: 'toy:a', objectStableId: cardAddress, predicate: 'closeMatch', confidence: 0.5 },
		{ subjectStableId: 'toy:b', objectStableId: null, abstained: true, instanceStableIdList: ['toy:b1', 'toy:b2', 'toy:b1'] },
	],
});
const machine = decisionBlockRows({ decisionBlockHash: 'd1', decisionBuffer: Buffer.from(machineText) });
checkEqual('a machine block: one row for the match, one for each instance of the no-match', machine.assertionRowList.map(({ subjectStableId }) => subjectStableId), ['toy:a', 'toy:b1', 'toy:b2']);
checkEqual('the no-match rows sit at their assertions\' ordinals', machine.abstentionRowList.map(({ rowOrdinal }) => rowOrdinal), [2, 3]);
checkIncludes('a skos predicate gets its prefix', machine.assertionRowList[0].interpretationEntryJson, '"predicate":"skos:closeMatch"');
checkIncludes('a no-match uses the no-match predicate', machine.assertionRowList[1].interpretationEntryJson, '"predicate":"skos:mappingRelation","object":"sssom:NoTermFound"');
checkEqual('a field the record lacks is left out of its record JSON', JSON.parse(machine.assertionRowList[0].assertionRecordJson).resolution, undefined);

checkEqual(
	'the address of the match, its hash typed in from shasum over the three addresses joined by new lines',
	machine.assertionRowList[0].assertionId,
	'https://w3id.org/EDUcore/assertion/d1/7b8981b211e2e714bc6db17a9bbcfb6f93e8a2ed69261e4b8d5e919c7a8ab1fb',
);

const stated = decisionBlockRows({
	decisionBlockHash: 'd4',
	decisionBuffer: Buffer.from(machineText.replace('"derived"', '"declared"').replace('"closeMatch"', '"owl:sameAs"')),
});
checkIncludes('a stated relation with a prefix is written as it is', stated.assertionRowList[0].interpretationEntryJson, '"predicate":"owl:sameAs"');

const unknownBasis = decisionBlockRows({ decisionBlockHash: 'd2', decisionBuffer: Buffer.from(machineText.replace('"derived"', '"guessed"')) });
checkIncludes('an unknown match basis is refused, naming the block and the basis', unknownBasis.error, 'decision block d2: its match basis "guessed"');
const nullVersion = decisionBlockRows({ decisionBlockHash: 'd5', decisionBuffer: Buffer.from(machineText.replace('"sourceVersion":2', '"sourceVersion":null').replace('"hubName":"CEDS",', '')) });
checkIncludes('a header without a version or a hub name is refused', nullVersion.error, 'has no sourceVersion, hubName');

const setText = '#curie_map: {}\n#object_source_version: "14.0.0.0"\nsubject_id\tpredicate_id\tobject_id\textra\ntoy:a\tskos:exactMatch\tceds:1\nx\n';
const set = decisionBlockRows({ decisionBlockHash: 'd3', decisionBuffer: Buffer.from(setText) });
checkEqual('a set without record_id', [set.blockFormRow.blockForm, set.blockFormRow.objectSourceVersionJson, set.assertionRowList[0].assertionId], ['setWithoutRecordId', '"14.0.0.0"', null]);
checkEqual('a set row is made over its cells', JSON.parse(set.assertionRowList[1].assertionRecordJson), { subject_id: 'x' });

const recordIdSetText = 'subject_id\trecord_id\tobject_id\ntoy:a\tmapping:abc\tceds:1\textra\ntoy:b\t\tceds:2\n';
const recordIdSet = decisionBlockRows({ decisionBlockHash: 'd6', decisionBuffer: Buffer.from(recordIdSetText) });
checkEqual(
	'a set with record_id: its rows are made over the columns and keep their own addresses',
	[recordIdSet.blockFormRow.blockForm, recordIdSet.blockFormRow.objectSourceVersionJson, recordIdSet.assertionRowList.map(({ assertionId, assertionRecordJson }) => [assertionId, assertionRecordJson])],
	[
		'setWithRecordId',
		null,
		[
			['mapping:abc', '{"subject_id":"toy:a","record_id":"mapping:abc","object_id":"ceds:1"}'],
			[null, '{"subject_id":"toy:b","record_id":"","object_id":"ceds:2"}'],
		],
	],
);

// --------------------------------------------------
// A MAPPING LAYER VERSION

const judgedText = JSON.stringify({ header: {}, decisionRecordList: [{ objectStableId: 'hubby:1' }, { objectStableId: '' }, {}] });
const raterHeader = '#object_source_version: "14"\nsubject_id\tpredicate_id\tobject_id\tauthor_id\tsubject_source_version\n';
const raterText = `${raterHeader}toy:a\tskos:exactMatch\thubby:1\thttps://example.org/rater/1\t2\ntoy:a\tskos:exactMatch\thubby:1\thttps://example.org/rater/2\t2\ntoy:b\tskos:mappingRelation\tsssom:NoTermFound\thttps://example.org/rater/1\t2\ntoy:c\tskos:exactMatch\thubby:2\t\t2\ntoy:d\tskos:exactMatch\thubby:2\thttps://a|https://b\t2\nzzz:e\tskos:exactMatch\thubby:2\thttps://example.org/rater/1\t2\n`;
const hubList = [{ hubKey: 'hubby', hubName: 'HUBBY' }];
const standardList = [{ standardKey: 'toy', standardName: 'TOY' }];
const counted = layerVersionCountRows({
	layerKey: 'jev-cfg-x',
	versionTag: 'v1',
	hubList,
	memberList: [
		{ pairKey: 'hubby@14::toy@2::toyPlugin::inferred', decisionBlockHash: 'j1' },
		{ pairKey: 'hubby@14::other@1::layer.r::curated', decisionBlockHash: 'r1' },
	],
	frozenTextByHash: { j1: judgedText, r1: raterText },
});
checkEqual(
	'a layer version is counted per standard and per hub: rows, mapped, abstained (a no-match row abstains)',
	counted.countRowList.map(({ countScope, scopeName, rowCount, mappedCount, abstainedCount }) => [countScope, scopeName, rowCount, mappedCount, abstainedCount]),
	[
		['hub', 'HUBBY', 9, 6, 3],
		['standard', 'other', 6, 5, 1],
		['standard', 'toy', 3, 1, 2],
	],
);
checkIncludes(
	'a member of a hub the version does not list is refused',
	layerVersionCountRows({ layerKey: 'l', versionTag: 'v', hubList, memberList: [{ pairKey: 'ctdl@1::toy@2', decisionBlockHash: 'j1' }], frozenTextByHash: { j1: judgedText } }).error,
	"layer 'l' version 'v': member ctdl@1::toy@2 names a hub",
);
checkIncludes(
	'a member whose block is not held is refused',
	layerVersionCountRows({ layerKey: 'l', versionTag: 'v', hubList, memberList: [{ pairKey: 'hubby@14::toy@2', decisionBlockHash: 'gone' }], frozenTextByHash: {} }).error,
	'decision block gone is not held',
);

// a judge's version can be many blocks of hundreds of megabytes: it is counted from each block's counts, read one at a time
const countMemberList = [
	{ pairKey: 'hubby@14::toy@2::toyPlugin::inferred', decisionBlockHash: 'j1' },
	{ pairKey: 'hubby@14::other@1::layer.r::curated', decisionBlockHash: 'r1' },
];
const countedFromCounts = layerVersionCountRows({
	layerKey: 'jev-cfg-x',
	versionTag: 'v1',
	hubList,
	memberList: countMemberList,
	countedByHash: { j1: countsOfDecisionText({ decisionBlockHash: 'j1', frozenText: judgedText }), r1: countsOfDecisionText({ decisionBlockHash: 'r1', frozenText: raterText }) },
});
checkEqual('counted from the blocks\' counts, the same rows as from their texts', countedFromCounts, counted);
checkIncludes(
	'given both texts and counts, it is refused',
	layerVersionCountRows({ layerKey: 'l', versionTag: 'v', hubList, memberList: countMemberList, frozenTextByHash: {}, countedByHash: {} }).error,
	'one of the two',
);
checkIncludes(
	'given neither, it is refused',
	layerVersionCountRows({ layerKey: 'l', versionTag: 'v', hubList, memberList: countMemberList }).error,
	'one of the two',
);
checkIncludes(
	'a member with no counts is refused',
	layerVersionCountRows({ layerKey: 'l', versionTag: 'v', hubList, memberList: countMemberList, countedByHash: { j1: { error: '', rowCount: 1, mappedCount: 1, abstainedCount: 0 } } }).error,
	'decision block r1 was not counted',
);

const raterHash = 'ab'.repeat(32);
const curated = curatedAssertionIdRows({ layerKey: 'raters', versionTag: 'r1', decisionBlockHash: raterHash, frozenText: raterText, standardList, hubList });
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const firstExpected = `https://w3id.org/EDUcore/assertion/${raterHash}/${sha256(
	['https://w3id.org/EDUcore/TOY/2/toy:a', 'http://www.w3.org/2004/02/skos/core#exactMatch', 'https://w3id.org/EDUcore/HUBBY/14/hubby:1', 'https://example.org/rater/1'].join('\n'),
)}`;
checkEqual('a curated row is addressed by subject, relation, object and its one author', curated.curatedAssertionIdRowList[0].assertionId, firstExpected);
checkEqual(
	'two authors of one link are two records; a no-match row has an address too',
	[curated.curatedAssertionIdRowList.length, new Set(curated.curatedAssertionIdRowList.map(({ assertionId }) => assertionId)).size, curated.curatedAssertionIdRowList[2].rowOrdinal],
	[3, 3, 3],
);
checkEqual(
	'rows with no author, two authors, or a subject of no listed standard get no address, and are named',
	curated.leftOutRowList.map(({ rowOrdinal, why }) => [rowOrdinal, why]),
	[
		[4, 'it has 0 authors, not one address'],
		[5, 'it has 2 authors, not one address'],
		[6, 'its subject is of no listed standard'],
	],
);
checkEqual(
	'a set that carries record_id gets no curated rows: it has its own',
	curatedAssertionIdRows({ layerKey: 'l', versionTag: 'v', decisionBlockHash: raterHash, frozenText: raterText.replace('author_id', 'record_id'), standardList, hubList }).curatedAssertionIdRowList,
	[],
);

finish();
