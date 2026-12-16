'use strict';

// Makes a new database file for one test, in a folder that goes when the test ends, and three fake
// blocks: two bases and a relationship between them.

const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { openStores } = require('../stores');
const { writeBlockText } = require('../../validators/lib/blockText/blockText');

const embeddingHeader = {
	embeddingModelVersion: 'model-a',
	embeddingEncoding: 'base64',
	embeddingDtype: 'float32',
	embeddingByteOrder: 'little-endian',
	embeddingDims: 1024,
};

const makeBaseBlock = ({ standardKey, embeddingRef }) =>
	writeBlockText({
		header: {
			kind: 'header',
			blockType: 'standardBase',
			serializerVersion: '2',
			standardKey,
			version: '1',
			stableUriPropertyName: 'id',
			resolutionKey: 'id',
			embeddingRefGrammar: 2,
			...embeddingHeader,
		},
		nodeList: [
			{
				stableId: `${standardKey}:root`,
				sourceName: standardKey.toUpperCase(),
				role: 'DmeRoot',
				labels: ['ForgedNode'],
				propertyByName: { name: standardKey },
				...(embeddingRef && { embeddingRef }),
			},
		],
		edgeList: [],
		requiredSchemaBlockRefIdList: null,
	}).block;

const makeRelationshipBlock = ({ firstBase, secondBase, decisionBlockHash }) =>
	writeBlockText({
		header: {
			kind: 'header',
			blockType: 'relationship',
			serializerVersion: '2',
			pairA: firstBase.header.standardKey,
			pairAVersion: firstBase.header.version,
			pairB: secondBase.header.standardKey,
			pairBVersion: secondBase.header.version,
			producer: 'inferred',
			...embeddingHeader,
		},
		nodeList: [],
		edgeList: [
			{
				edgeType: 'CLOSE_MATCH',
				fromStableId: `${firstBase.header.standardKey}:root`,
				toStableId: `${secondBase.header.standardKey}:root`,
				fromSourceName: 'A',
				toSourceName: 'B',
				propertyByName: { decisionBlockHash },
			},
		],
		requiredSchemaBlockRefIdList: [firstBase.schemaBlockRefId, secondBase.schemaBlockRefId].sort(),
	}).block;

const makeTestFolder = () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'graphBuilderStores-'));
	process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));

	const databaseFilePath = path.join(folder, 'working.sqlite');
	const database = new Database(databaseFilePath);
	database.exec(fs.readFileSync(path.join(__dirname, 'databaseTables.sql'), 'utf8'));
	database.close();

	const publishedAddressFilePath = path.join(folder, 'published.sqlite');
	const publishedAddressDatabase = new Database(publishedAddressFilePath);
	publishedAddressDatabase.exec('CREATE TABLE publishedManifests (manifestRefId TEXT PRIMARY KEY)');
	publishedAddressDatabase.close();

	return { databaseFilePath, publishedAddressFilePath };
};

// The rows of a table, read by a connection of the test's own.
const countRows = ({ databaseFilePath, tableName }) => {
	const database = new Database(databaseFilePath, { readonly: true });
	const rowCount = database.prepare(`SELECT count(*) FROM ${tableName}`).pluck().get();
	database.close();
	return rowCount;
};

const makeTestStores = (callback) => {
	const filePaths = makeTestFolder();
	openStores(filePaths, (err, stores) => {
		if (err) {
			throw new Error(err);
		}
		callback({ stores, ...filePaths });
	});
};

module.exports = { makeTestStores, makeTestFolder, makeBaseBlock, makeRelationshipBlock, countRows };
