'use strict';

// The derived rows of small made-up blocks. The real proof is the bench test checkDerivedRows
// (P3, P4), against hundreds of thousands of published rows; this keeps the odd cases in view.

const { schemaBlockRows, decisionBlockRows } = require('../lib/derivedRows/derivedRows');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const textOf = (lineList) => Buffer.from(`${lineList.map((line) => JSON.stringify(line)).join('\n')}\n`);
const cardAddress = 'https://w3id.org/EDUcore/CEDStandards/hub/14.0.0.0/abc';

// --------------------------------------------------
// A BASE BLOCK

const baseBuffer = textOf([
	{ kind: 'header', blockType: 'standardBase', standardKey: 'toy', version: 2 },
	{ kind: 'node', ref: { source: 'TOY', id: 'toy:a' }, stableId: 'toy:a', properties: { description: ['first'], definition: [''], parentId: ['toy:root'] }, embedding: 'xx' },
	{ kind: 'node', ref: { source: 'TOY', id: cardAddress }, labels: ['HubReference'], stableId: cardAddress, properties: { referenceTier: ['value'], propertyDefinition: ['said of the property'], name: ['Card'] } },
	{ kind: 'node', ref: { source: 'TOY', id: 'https://w3id.org/EDUcore/CEDStandards/hub/hubDefinition/CEDS' }, labels: ['HubDefinition'], stableId: 'https://w3id.org/EDUcore/CEDStandards/hub/hubDefinition/CEDS' },
]);
const base = schemaBlockRows({ schemaBlockRefId: 'b1', blockBuffer: baseBuffer });
checkEqual('a base block gives an element row for each node', base.elementRowList.length, 3);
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
const relationshipBuffer = textOf([
	{ kind: 'header', blockType: 'relationship', pairA: 'toy', pairAVersion: 2, pairB: 'other', pairBVersion: '1' },
	answerEdge,
	answerEdge,
	{ kind: 'edge', type: 'DECLARED_CORRESPONDENCE', fromRef: { source: 'OTHER', id: 'ceterms:x' }, toRef: { source: 'TOY', id: 'toy:a' }, properties: { sourcePredicate: ['skos:exactMatch'] } },
]);
const standardNameByStandardKey = { toy: 'TOY', other: 'OTHER' };
const relationship = schemaBlockRows({ schemaBlockRefId: 'r1', blockBuffer: relationshipBuffer, standardNameByStandardKey });
checkEqual('the same answer edge twice gives one row', relationship.answerEdgeRowList.length, 1);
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
checkEqual('the cited decision block is found', relationship.citedDecisionBlockHashList, ['d1']);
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

const unknownBasisText = machineText.replace('"derived"', '"guessed"');
const unknownBasis = decisionBlockRows({ decisionBlockHash: 'd2', decisionBuffer: Buffer.from(unknownBasisText) });
checkEqual('an unknown match basis gives no rows and says why', [unknownBasis.assertionRowList.length, unknownBasis.blockFormRow.edgeShapeFault.includes('"guessed"')], [0, true]);

const setText = '#curie_map: {}\n#object_source_version: "14.0.0.0"\nsubject_id\tpredicate_id\tobject_id\textra\ntoy:a\tskos:exactMatch\tceds:1\nx\n';
const set = decisionBlockRows({ decisionBlockHash: 'd3', decisionBuffer: Buffer.from(setText) });
checkEqual('a set without record_id', [set.blockFormRow.blockForm, set.blockFormRow.objectSourceVersionJson, set.assertionRowList[0].assertionId], ['setWithoutRecordId', '"14.0.0.0"', null]);
checkEqual('a set row is made over its cells', JSON.parse(set.assertionRowList[1].assertionRecordJson), { subject_id: 'x' });

finish();
