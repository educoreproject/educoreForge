'use strict';

// Blocks with their vectors and decisions: saved, opened, and refused when something is missing.
// The store's calls finish before they return, so the checks stand one after another.

const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');
const { makeTestStores, countRows } = require('./makeTestStores');
const { vectorIdFor } = require('../../validators/lib/vectorId');
const madeUpThings = require('../../validators/test/madeUpThings');
const { sha256 } = require('../lib/sha256');

const { embeddingModelVersion, embeddingDims, makeVectorBuffer } = madeUpThings;
const { makeBaseBlock, makeRelationshipBlock, makeDecisionBuffer } = madeUpThings;

const producedBy = "graphBuilder 'toy'";
const firstBase = makeBaseBlock({ standardKey: 'ant', searchText: 'a text' });
const { embeddingRef } = firstBase.nodeByStableId.get('ant:root');
const makeVector = () => ({
	vectorId: embeddingRef,
	embeddingModelVersion,
	embeddingDims,
	sourceText: 'a text',
	vectorBuffer: makeVectorBuffer(3),
});

const secondBase = makeBaseBlock({ standardKey: 'bee' });
const decisionBuffer = makeDecisionBuffer();
const decisionBlockHash = sha256(decisionBuffer);
const relationship = makeRelationshipBlock({ firstBase, secondBase, decisionBlockHash });
const decisions = { decisionBuffer, pairKey: 'bee@1::ant@1::name::inferred' };

makeTestStores(({ stores, databaseFilePath }) => {
	const count = (tableName) => countRows({ databaseFilePath, tableName });

	// --------------------------------------------------
	// BASE BLOCKS

	stores.saveForgeResult({ blockList: [firstBase], vectorList: [], producedBy }, (err) => {
		checkIncludes('a vector is missing: refused', err, `vectors that ant@1_base points to are not there, the first of them ${embeddingRef}`);
		checkEqual('nothing was saved', count('blocks'), 0);
	});

	stores.saveForgeResult({ blockList: [firstBase], vectorList: [makeVector()], producedBy }, (err, result) => {
		checkEqual('saved', [err, result], ['', { schemaBlockRefIdList: [firstBase.schemaBlockRefId], alreadySavedList: [] }]);
	});

	stores.saveForgeResult({ blockList: [firstBase], vectorList: [makeVector()], producedBy }, (err, result) => {
		checkEqual('saved twice', [err, result.alreadySavedList], ['', [firstBase.schemaBlockRefId]]);
		checkEqual('one block and one vector are there', [count('blocks'), count('vectors')], [1, 1]);
	});

	stores.getBlock({ schemaBlockRefId: firstBase.schemaBlockRefId }, (err, { createdAt, ...blockRow }) => {
		checkEqual('opened', blockRow, {
			schemaBlockRefId: firstBase.schemaBlockRefId,
			blockType: 'standardBase',
			subject: 'ant@1_base',
			version: '1',
			requiredSchemaBlockRefIdList: null,
			producedBy,
			byteCount: firstBase.blockBuffer.length,
			blockBuffer: firstBase.blockBuffer,
		});
		checkTrue('the time is there', createdAt);
	});

	stores.getBlock({ schemaBlockRefId: 'nowhere' }, (err) => checkIncludes('no such block', err, 'there is no block nowhere'));

	stores.getVectorList({ vectorIdList: [embeddingRef] }, (err, vectorList) => {
		checkEqual('the vector', vectorList, [{ vectorId: embeddingRef, vectorBuffer: makeVectorBuffer(3) }]);
	});
	stores.getVectorList({ vectorIdList: [embeddingRef, 'x1'] }, (err) => {
		checkIncludes('a vector that is not there', err, '1 vectors are not there, the first of them x1');
	});

	// --------------------------------------------------
	// WHAT IS WRONG IN ITSELF IS NOT SAVED

	const tryToSave = (what, request, part) =>
		stores.saveForgeResult({ blockList: [], vectorList: [], producedBy, ...request }, (err) => {
			checkIncludes(what, err, part);
			checkEqual(`${what}: nothing was saved`, [count('blocks'), count('vectors')], [1, 1]);
		});
	const otherVector = { ...makeVector(), sourceText: 'other', vectorId: vectorIdFor({ ...makeVector(), sourceText: 'other' }) };

	tryToSave('a block under a wrong ID', { blockList: [{ ...secondBase, schemaBlockRefId: 'ab'.repeat(32) }] }, 'its text gives');
	const cutBuffer = secondBase.blockBuffer.subarray(0, -1);
	tryToSave(
		'a block with a fault',
		{ blockList: [{ ...secondBase, blockBuffer: cutBuffer, schemaBlockRefId: sha256(cutBuffer) }] },
		'bee@1_base: textIsWellFormed',
	);
	tryToSave('a short vector', { vectorList: [{ ...otherVector, vectorBuffer: Buffer.alloc(3, 1) }] }, 'It has 3 bytes');
	tryToSave('a list for a vector', { vectorList: [{ ...otherVector, vectorBuffer: new Float32Array(1024).fill(1) }] }, 'vector');
	tryToSave('a vector under a wrong ID', { vectorList: [{ ...otherVector, vectorId: 'cd'.repeat(32) }] }, 'should have the ID');

	// --------------------------------------------------
	// A RELATIONSHIP BLOCK AND ITS DECISIONS

	const untypedBuffer = Buffer.from(relationship.blockBuffer.toString().replace('"type":"CLOSE_MATCH"', '"type":""'));
	const untypedBlock = { ...relationship, blockBuffer: untypedBuffer, schemaBlockRefId: sha256(untypedBuffer) };
	stores.saveBridgeResult({ block: untypedBlock, decisions, producedBy }, (err) => {
		checkIncludes('a link without a type', err, 'type is empty');
		checkEqual('and nothing was saved', [count('blocks'), count('decisionBlocks')], [1, 0]);
	});

	stores.saveBridgeResult(
		{ block: relationship, decisions: { ...decisions, decisionBuffer: Buffer.from('{"header":{}}') }, producedBy },
		(err) => checkIncludes('decisions with a fault', err, 'threePartsInOrder'),
	);

	stores.saveBridgeResult({ block: relationship, decisions, producedBy }, (err) => {
		checkIncludes('a base is missing: refused', err, secondBase.schemaBlockRefId);
		checkEqual('neither block nor decisions were saved', [count('blocks'), count('decisionBlocks')], [1, 0]);
	});

	stores.saveForgeResult({ blockList: [secondBase], vectorList: [], producedBy }, (err) => checkEqual('second base', err, ''));

	stores.saveBridgeResult({ block: relationship, producedBy }, (err) => {
		checkIncludes('the decisions are missing: refused', err, decisionBlockHash);
		checkEqual('the relationship was not saved', count('blocks'), 2);
	});

	stores.saveBridgeResult({ block: relationship, decisions, producedBy }, (err, result) => {
		checkEqual('both saved', [err, result], [
			'',
			{ schemaBlockRefId: relationship.schemaBlockRefId, decisionBlockHash, alreadySaved: false },
		]);
	});
	stores.saveBridgeResult({ block: relationship, decisions, producedBy }, (err, result) => {
		checkEqual('both saved twice', [err, result.alreadySaved, count('decisionBlocks')], ['', true, 1]);
	});

	stores.getDecisions({ decisionBlockHash }, (err, result) => checkEqual('the decisions', result, decisions));

	stores.findRelationshipBlocks(
		{
			subject: 'ant@1_rel_bee@1_close',
			requiredSchemaBlockRefIdList: [secondBase.schemaBlockRefId, firstBase.schemaBlockRefId],
		},
		(err, rowList) => {
			checkEqual('found by subject and bases', rowList.map(({ schemaBlockRefId }) => schemaBlockRefId), [
				relationship.schemaBlockRefId,
			]);
		},
	);

	// --------------------------------------------------
	// LISTS AND SHORT IDS

	stores.getBlockRowList({}, (err, rowList) => {
		checkEqual('the newest first', rowList.map(({ subject }) => subject), [
			'ant@1_rel_bee@1_close',
			'bee@1_base',
			'ant@1_base',
		]);
	});
	stores.getBlockRowList({ schemaBlockRefIdList: [secondBase.schemaBlockRefId, 'gone'] }, (err) => {
		checkIncludes('a listed block that is not there', err, 'there is no block gone');
	});
	stores.findId({ kind: 'block', shortId: firstBase.schemaBlockRefId.slice(0, 8) }, (err, wholeId) => {
		checkEqual('eight characters find one', wholeId, firstBase.schemaBlockRefId);
	});
	stores.findId({ kind: 'block', shortId: 'ab12' }, (err) => checkIncludes('too short', err, 'ab12 is too short'));
	stores.findId({ kind: 'manifest', shortId: 'ab123456' }, (err) =>
		checkIncludes('none', err, 'there is no manifest whose ID begins with ab123456'),
	);

	stores.close();
});

// --------------------------------------------------
// A DAMAGED TEXT, AND TWO IDS THAT BEGIN ALIKE

const Database = require('better-sqlite3');

makeTestStores(({ stores, databaseFilePath }) => {
	const database = new Database(databaseFilePath);
	const insert = database.prepare("INSERT INTO blocks (refId, kind, subject, text) VALUES (?, 'standardBase', 's', 'x')");
	insert.run('abcdef0123');
	insert.run('abcdef0145');
	database
		.prepare("INSERT INTO vectors (vectorId, modelVersion, dims, dtype, inputText, vector, vectorHash) VALUES ('v1', 'm', 1024, 'float32', 't', x'00', 'h')")
		.run();
	database.prepare("INSERT INTO decisionBlocks (decisionBlockHash, pairKey, frozenText) VALUES ('d1', 'p', 'x')").run();
	database.close();

	stores.findId({ kind: 'block', shortId: 'abcdef01' }, (err) =>
		checkIncludes('two are found: both are named', err, 'abcdef0123, abcdef0145'),
	);
	stores.getBlock({ schemaBlockRefId: 'abcdef0123' }, (err) =>
		checkIncludes('a text that does not fit its ID', err, `the text of block abcdef0123 (s) has the hash ${sha256('x')}`),
	);
	stores.getVectorList({ vectorIdList: ['v1'] }, (err) => checkIncludes('a damaged vector', err, 'the vector v1 does not have the hash h'));
	stores.getDecisions({ decisionBlockHash: 'd1' }, (err) => checkIncludes('damaged decisions', err, 'the text of decisions d1 (p) has the hash'));
	stores.findId({ kind: 'block' }, (err) => checkIncludes('no ID at all', err, 'too short'));
	stores.close();
});

// --------------------------------------------------
// HOW THE DATABASE IS OPENED

const { openDatabase } = require('../lib/openDatabase');
const { makeTestFolder } = require('./makeTestStores');

openDatabase(makeTestFolder(), (err, database) => {
	const readSetting = (name) => database.pragma(name, { simple: true });
	checkEqual('it waits a minute for another writer', readSetting('busy_timeout'), 60000);
	checkEqual('write-ahead mode', readSetting('journal_mode'), 'wal');
	checkEqual('each save goes to the drive', [readSetting('synchronous'), readSetting('fullfsync')], [2, 1]);
	checkEqual('foreign keys', readSetting('foreign_keys'), 1);
	database.close();
});

const { openStores } = require('../stores');
openStores({ databaseFilePath: undefined }, (err) => checkIncludes('no path', err, 'no database path was given'));
openStores({ databaseFilePath: '/nowhere/at.all' }, (err) => checkIncludes('no file', err, 'opening /nowhere/at.all'));

finish();
