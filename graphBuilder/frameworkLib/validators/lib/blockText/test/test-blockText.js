'use strict';

const crypto = require('crypto');
const { checkEqual, checkTrue, finish } = require('../../../../../test/testKit');
const { writeBlockText, readWholeBlock, subjectForHeader } = require('../blockText');

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

// --------------------------------------------------
// A BASE BLOCK, TYPED BY HAND

const vectorPointer = 'ab'.repeat(32);
const baseText = [
	'{"kind":"header","blockType":"standardBase","serializerVersion":"2","standardKey":"toy","version":"1.0-draft","stableUriPropertyName":"toyId","resolutionKey":"toyId","embeddingRefGrammar":2,"embeddingModelVersion":"model-a","embeddingEncoding":"base64","embeddingDtype":"float32","embeddingByteOrder":"little-endian","embeddingDims":1024}',
	'{"kind":"node","ref":{"source":"TOY","id":"toy:Z"},"labels":["ForgedNode","StandardBase","ToyClass"],"stableId":"toy:Z","properties":{"embeddingModelVersion":["model-a"],"name":["Zoë"],"role":["DmeClass"],"sourceFiles":["z.txt"]},"embeddingRef":"' +
		vectorPointer +
		'","embeddingModelVersion":"model-a"}',
	'{"kind":"node","ref":{"source":"TOY","id":"toy:a"},"labels":["ForgedNode","StandardBase"],"stableId":"toy:a","properties":{"emptyList":[],"role":["DmeProperty"]}}',
	'{"kind":"edge","type":"HAS_PROPERTY","fromRef":{"source":"TOY","id":"toy:Z"},"toRef":{"source":"TOY","id":"toy:a"},"properties":{"order":[1],"provenanceTier":["structural"]}}',
	'{"kind":"edge","type":"HAS_PROPERTY","fromRef":{"source":"TOY","id":"toy:Z"},"toRef":{"source":"TOY","id":"toy:a"},"properties":{"order":[2],"provenanceTier":["structural"]}}',
	'{"kind":"edge","type":"REFERENCES","fromRef":{"source":"TOY","id":"toy:Z"},"toRef":{"source":"TOY","id":"toy:Z"},"properties":{"provenanceTier":["structural"]}}',
]
	.map((line) => `${line}\n`)
	.join('');

const readText = (text) =>
	readWholeBlock({ blockRow: { blockBuffer: Buffer.from(text, 'utf8'), requiredSchemaBlockRefIdList: null } });

const baseBlock = readText(baseText);

checkEqual('a node in memory', baseBlock.nodeByStableId.get('toy:Z'), {
	stableId: 'toy:Z',
	sourceName: 'TOY',
	role: 'DmeClass',
	labels: ['ForgedNode', 'StandardBase', 'ToyClass'],
	propertyByName: { name: 'Zoë', sourceFiles: ['z.txt'] },
	embeddingRef: vectorPointer,
});
checkEqual('an edge in memory', baseBlock.edgeList[0], {
	edgeType: 'HAS_PROPERTY',
	fromStableId: 'toy:Z',
	toStableId: 'toy:a',
	fromSourceName: 'TOY',
	toSourceName: 'TOY',
	propertyByName: { order: 1, provenanceTier: 'structural' },
});

const writtenBase = writeBlockText({
	header: Object.fromEntries(Object.entries(baseBlock.header).reverse()),
	nodeList: [...baseBlock.nodeByStableId.values()].reverse(),
	edgeList: [...baseBlock.edgeList].reverse(),
	requiredSchemaBlockRefIdList: null,
});

checkEqual('the text of a base block', writtenBase.block.blockBuffer.toString('utf8'), baseText);
checkEqual('its ID', writtenBase.block.schemaBlockRefId, sha256(baseText));
checkEqual('its subject', writtenBase.block.subject, 'toy@1_0_draft_base');
checkEqual('its version', writtenBase.block.version, '1.0-draft');
checkEqual('its counts', [writtenBase.nodeCount, writtenBase.edgeCount], [2, 3]);
checkEqual('what it requires', writtenBase.block.requiredSchemaBlockRefIdList, null);

const changedBase = writeBlockText({
	header: baseBlock.header,
	nodeList: [...baseBlock.nodeByStableId.values()].map((node) => ({
		...node,
		propertyByName: { ...node.propertyByName, name: 'Zoé' },
	})),
	edgeList: baseBlock.edgeList,
	requiredSchemaBlockRefIdList: null,
});
checkTrue('one changed letter gives another ID', changedBase.block.schemaBlockRefId !== sha256(baseText));

// --------------------------------------------------
// A STRUCTURAL RELATIONSHIP BLOCK: ITS EDGES ARE SORTED BY SOURCE FIRST

const relationshipHeader = {
	kind: 'header',
	blockType: 'relationship',
	serializerVersion: '2',
	pairA: 'toy',
	pairAVersion: '1.0',
	pairB: 'zoo',
	pairBVersion: '(2) beta',
	producer: 'structural',
	embeddingModelVersion: 'model-a',
	embeddingEncoding: 'base64',
	embeddingDtype: 'float32',
	embeddingByteOrder: 'little-endian',
	embeddingDims: 1024,
};
const makeEdge = (fromSourceName, fromStableId) => ({
	edgeType: 'REFERENCES',
	fromStableId,
	toStableId: 'x',
	fromSourceName,
	toSourceName: 'TOY',
	propertyByName: {},
});
const { block: structuralBlock } = writeBlockText({
	header: relationshipHeader,
	nodeList: [],
	edgeList: [makeEdge('ZOO', 'a'), makeEdge('OTHER', 'b')],
	requiredSchemaBlockRefIdList: ['1', '2'],
});
checkEqual(
	'the source decides before the ID',
	structuralBlock.edgeList.map(({ fromStableId }) => fromStableId),
	['b', 'a'],
);

// --------------------------------------------------
// SUBJECTS

checkEqual('a structural subject', structuralBlock.subject, 'toy@1_0_rel_zoo@2_beta_struct');
checkEqual('a relationship takes the version of its first standard', structuralBlock.version, '1.0');
checkEqual(
	'a subject with a discriminator',
	subjectForHeader({ header: { ...relationshipHeader, producer: 'inferred', discriminator: 'borrowed' } }),
	'toy@1_0_rel_zoo@2_beta_close~borrowed',
);
checkEqual(
	'a layer',
	subjectForHeader({
		header: { blockType: 'layer', standardKey: 'toy', version: '1.0', layerKey: 'notes', layerVersion: '3.1' },
	}),
	'toy@1_0_layer_notes@3_1',
);

// --------------------------------------------------
// A COPY OF A NODE CARRIES ITS VECTOR

const vectorBuffer = Buffer.alloc(4096, 7);
const { block: closeBlock } = writeBlockText({
	header: { ...relationshipHeader, producer: 'inferred' },
	nodeList: [{ stableId: 'a', sourceName: 'TOY', role: 'DmeClass', labels: ['B', 'A'], propertyByName: {}, vectorBuffer }],
	edgeList: [],
	requiredSchemaBlockRefIdList: ['1', '2'],
});
const [, copyLineText] = closeBlock.blockBuffer.toString('utf8').split('\n');
checkEqual(
	'the line of a copy',
	copyLineText,
	`{"kind":"node","ref":{"source":"TOY","id":"a"},"labels":["A","B"],"stableId":"a","properties":{"embeddingModelVersion":["model-a"],"role":["DmeClass"]},"embedding":"${vectorBuffer.toString('base64')}","embeddingModelVersion":"model-a"}`,
);
checkTrue(
	'the vector comes back',
	readText(closeBlock.blockBuffer.toString('utf8')).nodeByStableId.get('a').vectorBuffer.equals(vectorBuffer),
);

// --------------------------------------------------
// THE WRITER RETURNS THE BLOCK THAT A READER GETS

const { block: untidyBlock } = writeBlockText({
	header: { ...baseBlock.header, standardKye: 'toy' },
	nodeList: [
		{
			stableId: 'toy:Z',
			sourceName: 'TOY',
			role: 'DmeClass',
			labels: ['B', 'A'],
			propertyByName: { note: ['only'], sourceFiles: 'f' },
		},
	],
	edgeList: [{ ...makeEdge('TOY', 'toy:Z'), toStableId: 'toy:Z', propertyByName: { order: [1] } }],
	requiredSchemaBlockRefIdList: null,
});
const untidyBlockRead = readText(untidyBlock.blockBuffer.toString('utf8'));
checkEqual('the header', untidyBlock.header, untidyBlockRead.header);
checkEqual('the nodes', untidyBlock.nodeByStableId, untidyBlockRead.nodeByStableId);
checkEqual('the edges', untidyBlock.edgeList, untidyBlockRead.edgeList);
checkEqual('a list of one is its one value', untidyBlock.nodeByStableId.get('toy:Z').propertyByName, {
	note: 'only',
	sourceFiles: ['f'],
});

finish();
