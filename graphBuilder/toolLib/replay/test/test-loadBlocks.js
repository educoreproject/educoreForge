'use strict';

// requireValidBlocks and loadBlocks on small made-up blocks, with a graphAccess that keeps what it is given.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { loadBlocks } = require('../lib/loadBlocks');
const { requireValidBlocks } = require('../lib/requireValidBlocks');

// --------------------------------------------------
// BLOCKS, AS TEXT

const line = (table) => `${JSON.stringify(table)}\n`;
const makeText = ({ header, nodeIdList = [], edgeList = [] }) =>
	[
		line({ kind: 'header', serializerVersion: '2', embeddingRefGrammar: 2, ...header }),
		...nodeIdList.map((stableId) => {
			const role = stableId.endsWith('root') ? 'DmeStandardRoot' : 'DmeClass';
			return line({
				...{ kind: 'node', ref: { source: 'TOY', id: stableId }, labels: ['ForgedNode', 'StandardBase'], stableId },
				properties: { name: [stableId], role: [role] },
			});
		}),
		...edgeList.map(([from, to, order]) =>
			line({
				...{ kind: 'edge', type: 'REFERENCES', fromRef: { source: 'TOY', id: from }, toRef: { source: 'TOY', id: to } },
				properties: { order: [order], provenanceTier: ['structural'] },
			}),
		),
	].join('');

const base = (version, extra) => ({ blockType: 'standardBase', standardKey: 'toy', version, ...extra });
const nodeIdList = ['toy:root', 'toy:a', 'toy:b'];
const modelOf = (embeddingModelVersion) => ({ embeddingModelVersion, embeddingDims: 4 });

const textByBlockId = {
	first: makeText({ header: base('1'), nodeIdList, edgeList: [['toy:a', 'toy:b', 1], ['toy:a', 'toy:b', 2]] }),
	second: makeText({ header: base('2'), nodeIdList: ['toy:root', 'toy:c'], edgeList: [['toy:root', 'toy:c', 1]] }),
	layer: makeText({
		header: { ...base('1'), blockType: 'layer', layerKey: 'notes', layerVersion: '1' },
		nodeIdList: ['toy:note'],
		edgeList: [['toy:note', 'toy:a', 1]],
	}),
	// its first edge is the first block's too
	link: makeText({
		header: { blockType: 'relationship', pairA: 'toy', pairAVersion: '1', pairB: 'other', pairBVersion: '1' },
		edgeList: [['toy:a', 'toy:b', 1], ['toy:a', 'other:x', 1]],
	}),
	modelOne: makeText({ header: base('3', modelOf('one')), nodeIdList: ['toy:d'] }),
	modelTwo: makeText({ header: base('4', modelOf('two')), nodeIdList: ['toy:e'] }),
};
const kindByBlockId = { layer: 'layer', link: 'relationship' };

const stores = {
	getBlock: ({ schemaBlockRefId }, callback) =>
		callback('', { subject: schemaBlockRefId, blockType: kindByBlockId[schemaBlockRefId] || 'standardBase', blockBuffer: Buffer.from(textByBlockId[schemaBlockRefId], 'utf8') }),
	getVectorList: (request, callback) => callback('', []),
};

// --------------------------------------------------
// ONE TRY

const tryBlocks = (idList, callback) => {
	const nodeIds = new Set();
	const graphAccess = {
		loadNodes: ({ nodeList }, done) => {
			nodeList.forEach(({ stableId }) => nodeIds.add(stableId));
			done('');
		},
		loadEdges: ({ edgeList }, done) => {
			const leftOutList = edgeList.filter(({ fromStableId, toStableId }) => !nodeIds.has(fromStableId) || !nodeIds.has(toStableId));
			done('', { writtenCount: edgeList.length - leftOutList.length, leftOutList });
		},
	};
	const memberList = idList.map((schemaBlockRefId) => ({ schemaBlockRefId, blockType: kindByBlockId[schemaBlockRefId] || 'standardBase' }));
	loadBlocks({ stores, graphAccess, graphHandle: {}, memberList }, callback);
};

// --------------------------------------------------
// THE TRIES

const taskList = new taskListPlus();
const addTry = (idList, check) => {
	taskList.push((args, next) => {
		tryBlocks(idList, (err, loaded) => {
			check({ err, loaded });
			next('', args);
		});
	});
};

addTry(['first', 'layer', 'link'], ({ err, loaded }) => {
	checkEqual('no error', err, '');
	checkEqual('an edge in two blocks counts once', [loaded.nodeCount, loaded.edgeCount, loaded.leftOutCount], [4, 3, 1]);
	checkEqual('which was left out', loaded.leftOutList.map(({ subject, count }) => [subject, count]), [['link', 1]]);
	checkEqual('the root', loaded.rootList, [{ stableId: 'toy:root', sourceName: 'TOY' }]);
	checkEqual("a block's header", loaded.headerByBlockId.get('link').pairB, 'other');
});
addTry(['layer', 'link'], ({ loaded }) => {
	checkEqual('without the base', [loaded.nodeCount, loaded.edgeCount, loaded.leftOutCount], [1, 0, 3]);
});
addTry(['first', 'second'], ({ loaded }) => {
	checkEqual('two versions share a node', [loaded.nodeCount, loaded.edgeCount], [4, 3]);
});
addTry(['modelOne', 'modelTwo'], ({ err }) => checkIncludes('two embedding models', err, 'modelTwo: its vectors are from two'));

// these short blocks lack what a real one must have
taskList.push((args, next) => {
	requireValidBlocks({ stores, memberList: [{ schemaBlockRefId: 'second' }] }, (err) => {
		checkIncludes('a block that is refused is named', err, 'second (second): ');
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, finish);
