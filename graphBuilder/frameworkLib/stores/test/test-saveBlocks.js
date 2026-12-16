'use strict';

// Blocks with their vectors and decisions: saved, opened, and refused when something is missing.
// The store's calls finish before they return, so the checks stand one after another.

const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');
const { makeTestStores, makeBaseBlock, makeRelationshipBlock, countRows } = require('./makeTestStores');
const { sha256 } = require('../lib/sha256');

const producedBy = "graphBuilder 'toy'";
const embeddingRef = 'ab'.repeat(32);
const makeVector = () => ({
	vectorId: embeddingRef,
	embeddingModelVersion: 'model-a',
	embeddingDims: 1024,
	sourceText: 'a text',
	vectorBuffer: Buffer.alloc(4096, 3),
});

const firstBase = makeBaseBlock({ standardKey: 'ant', embeddingRef });
const secondBase = makeBaseBlock({ standardKey: 'bee' });
const decisionBuffer = Buffer.from('{"header":{}}');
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
		checkEqual('the vector', vectorList, [{ vectorId: embeddingRef, vectorBuffer: Buffer.alloc(4096, 3) }]);
	});
	stores.getVectorList({ vectorIdList: [embeddingRef, 'x1'] }, (err) => {
		checkIncludes('a vector that is not there', err, '1 vectors are not there, the first of them x1');
	});

	// --------------------------------------------------
	// A RELATIONSHIP BLOCK AND ITS DECISIONS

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
	database.close();

	stores.findId({ kind: 'block', shortId: 'abcdef01' }, (err) =>
		checkIncludes('two are found: both are named', err, 'abcdef0123, abcdef0145'),
	);
	stores.getBlock({ schemaBlockRefId: 'abcdef0123' }, (err) =>
		checkIncludes('a text that does not fit its ID', err, `the text of block abcdef0123 (s) has the hash ${sha256('x')}`),
	);
	stores.close();
});

const { openStores } = require('../stores');
openStores({ databaseFilePath: undefined }, (err) => checkIncludes('no path', err, 'no database path was given'));
openStores({ databaseFilePath: '/nowhere/at.all' }, (err) => checkIncludes('no file', err, 'opening /nowhere/at.all'));

finish();
