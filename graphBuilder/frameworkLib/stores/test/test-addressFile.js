'use strict';

// The address file: made empty in the agreed format, opened only when its tables are exactly that,
// and written in one transaction, all or nothing.

const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');
const { openAddressFile, makeEmptyAddressFile } = require('../stores');
const { sha256 } = require('../lib/sha256');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'graphBuilderAddressFile-'));
process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));
const inFolder = (fileName) => path.join(folder, fileName);

const countRows = ({ filePath, tableName }) => {
	const database = new Database(filePath, { readonly: true });
	const rowCount = database.prepare(`SELECT count(*) FROM ${tableName}`).pluck().get();
	database.close();
	return rowCount;
};

const changeFile = ({ filePath, statementText }) => {
	const database = new Database(filePath);
	database.exec(statementText);
	database.close();
};

const blockText = 'a block, which is only text here';
const blockRow = {
	refId: sha256(blockText),
	kind: 'standardBase',
	subject: 'ant@1_base',
	version: '1',
	requiresJson: null,
	text: Buffer.from(blockText),
	producedBy: null,
};
const blockIdentity = { tableName: 'schemaBlocks', identityColumnNameList: ['refId'] };

const elementRow = (stableId) => ({
	schemaBlockRefId: blockRow.refId,
	standardName: 'Ant',
	standardVersion: '1',
	standardKey: 'ant',
	elementStableId: stableId,
	parentStableId: null,
	definitionText: null,
	nodeJson: '{}',
});
const indexedSource = (rowList) => ({
	completenessTableName: 'derivedIndexedSources',
	sourceKind: 'schemaBlock',
	sourceIdentity: blockRow.refId,
	rowGroupList: [{ tableName: 'derivedElementIndex', rowList }],
});

const taskList = new taskListPlus();

// --------------------------------------------------
// MADE EMPTY, AND OPENED

taskList.push((args, next) => {
	const emptyFilePath = inFolder('empty.sqlite');
	makeEmptyAddressFile({ addressFilePath: emptyFilePath }, (err) => {
		checkEqual('an empty file is made', err, '');
		makeEmptyAddressFile({ addressFilePath: emptyFilePath }, (againErr) => {
			checkIncludes('one is never made over another', againErr, 'there is already a file');
			next('', { ...args, emptyFilePath });
		});
	});
});

taskList.push((args, next) => {
	openAddressFile({ addressFilePath: args.emptyFilePath, accessMode: 'read' }, (err, addressFile) => {
		checkEqual('the empty file opens to read', err, '');
		checkTrue('reading gives no writer', addressFile && !addressFile.writeInOneTransaction);
		addressFile.close();
		openAddressFile({ addressFilePath: args.emptyFilePath, accessMode: 'change' }, (modeErr) => {
			checkIncludes('an unknown access mode', modeErr, 'accessMode is change');
			next('', args);
		});
	});
});

// --------------------------------------------------
// ANYTHING ELSE IS REFUSED

const damageList = [
	{ what: 'one column more', statementText: 'ALTER TABLE agents ADD COLUMN extra TEXT', expected: 'agents' },
	{ what: 'a trigger missing', statementText: 'DROP TRIGGER schemaBlocksNoUpdate', expected: 'schemaBlocksNoUpdate' },
	{ what: 'an index missing', statementText: 'DROP INDEX derivedAssertionsBySubject', expected: 'derivedAssertionsBySubject' },
	{ what: 'a table more', statementText: 'CREATE TABLE helpful (a TEXT)', expected: 'helpful' },
	{ what: 'an unknown format number', statementText: 'PRAGMA user_version = 2', expected: 'user_version) is 2' },
	{ what: 'another journal', statementText: 'PRAGMA journal_mode = WAL', expected: 'journal mode is wal' },
];

damageList.forEach(({ what, statementText, expected }, index) => {
	taskList.push((args, next) => {
		const damagedFilePath = inFolder(`damaged${index}.sqlite`);
		fs.copyFileSync(args.emptyFilePath, damagedFilePath);
		changeFile({ filePath: damagedFilePath, statementText });
		openAddressFile({ addressFilePath: damagedFilePath, accessMode: 'read' }, (err) => {
			checkIncludes(`refused: ${what}`, err, expected);
			next('', args);
		});
	});
});

taskList.push((args, next) => {
	const versionFilePath = inFolder('versionOne.sqlite');
	fs.copyFileSync(args.emptyFilePath, versionFilePath);
	changeFile({ filePath: versionFilePath, statementText: 'PRAGMA user_version = 1' });
	openAddressFile({ addressFilePath: versionFilePath, accessMode: 'read' }, (err, addressFile) => {
		checkEqual('format number 1 is today\'s format too', err, '');
		addressFile && addressFile.close();
		next('', args);
	});
});

// --------------------------------------------------
// WRITTEN ALL OR NOTHING

taskList.push((args, next) => {
	const writtenFilePath = inFolder('written.sqlite');
	fs.copyFileSync(args.emptyFilePath, writtenFilePath);
	openAddressFile({ addressFilePath: writtenFilePath, accessMode: 'write' }, (err, addressFile) => {
		checkEqual('it opens to write', err, '');
		next(err, { ...args, writtenFilePath, addressFile });
	});
});

taskList.push((args, next) => {
	const { addressFile } = args;
	const work = (writer, done) => {
		writer.writeRecordRow({ ...blockIdentity, row: blockRow }, (err, outcome) => {
			checkEqual('a new block is written', outcome, { written: true });
			writer.writeRecordRow({ ...blockIdentity, row: blockRow }, (againErr, againOutcome) => {
				checkEqual('the same block again is left alone', againOutcome, { written: false });
				writer.writeDerivedSource(indexedSource([elementRow('ant:1'), elementRow('ant:2')]), (derivedErr, derived) => {
					checkEqual('its rows are written', derived, { written: true, derivedRowCount: 2 });
					writer.writeDerivedSource(indexedSource([elementRow('ant:3')]), (secondErr, second) => {
						checkEqual('an indexed source is not indexed twice', second, { written: false });
						done(err || againErr || derivedErr || secondErr, 'finished');
					});
				});
			});
		});
	};
	addressFile.writeInOneTransaction({ doing: 'a first publish', work }, (err, result) => {
		checkEqual('the transaction is committed', [err, result], ['', 'finished']);
		next('', args);
	});
});

taskList.push((args, next) => {
	const { writtenFilePath } = args;
	const database = new Database(writtenFilePath, { readonly: true });
	const { textType, text } = database.prepare('SELECT typeof(text) AS textType, text FROM schemaBlocks').get();
	database.close();
	checkEqual('a text given as bytes is kept as text', [textType, text], ['text', blockText]);
	checkEqual('the completeness row counts the rows', countRows({ filePath: writtenFilePath, tableName: 'derivedElementIndex' }), 2);
	next('', args);
});

taskList.push((args, next) => {
	const { addressFile, writtenFilePath } = args;
	const changedRow = { ...blockRow, subject: 'ant@2_base' };
	const otherText = 'another block';
	const otherRow = { ...blockRow, refId: sha256(otherText), text: Buffer.from(otherText) };
	const work = (writer, done) => {
		writer.writeRecordRow({ ...blockIdentity, row: otherRow }, (err) => {
			checkEqual('another block is written for now', err, '');
			writer.writeRecordRow({ ...blockIdentity, row: changedRow }, done);
		});
	};
	addressFile.writeInOneTransaction({ doing: 'a changed block', work }, (err) => {
		checkIncludes('a changed record row is refused', err, 'with a different subject');
		checkIncludes('and nothing is written', err, 'nothing was written');
		checkEqual('the other block went too', countRows({ filePath: writtenFilePath, tableName: 'schemaBlocks' }), 1);
		next('', args);
	});
});

taskList.push((args, next) => {
	const { addressFile } = args;
	addressFile.writeInOneTransaction({ doing: 'a broken row', work: (writer, done) => writer.writeRecordRow({ ...blockIdentity, row: { ...blockRow, refId: 'short' } }, done) }, (err) => {
		checkIncludes('what SQLite refuses rolls back too', err, 'CHECK constraint failed');
		addressFile.close();
		next('', args);
	});
});

taskList.push((args, next) => {
	const agentsFilePath = inFolder('agents.sqlite');
	changeFile({ filePath: args.writtenFilePath, statementText: "INSERT INTO agents (agentIri, agentKind, displayName) VALUES ('https://example.org/a', 'organisation', 'A')" });
	makeEmptyAddressFile({ addressFilePath: agentsFilePath, agentsFromFilePath: args.writtenFilePath }, (err) => {
		checkEqual('an empty file can take the agents of another', [err, countRows({ filePath: agentsFilePath, tableName: 'agents' })], ['', 1]);
		checkEqual('and nothing else', countRows({ filePath: agentsFilePath, tableName: 'schemaBlocks' }), 0);
		changeFile({ filePath: args.writtenFilePath, statementText: "INSERT INTO agents (agentIri, agentKind, displayName) VALUES ('https://example.org/b', 'person', 'B')" });
		const namedFilePath = inFolder('namedAgents.sqlite');
		makeEmptyAddressFile({ addressFilePath: namedFilePath, agentsFromFilePath: args.writtenFilePath, agentIriList: ['https://example.org/a'] }, (namedErr) => {
			checkEqual('or only the agents named', [namedErr, countRows({ filePath: namedFilePath, tableName: 'agents' })], ['', 1]);
		});
		const missingFilePath = inFolder('missingAgent.sqlite');
		makeEmptyAddressFile({ addressFilePath: missingFilePath, agentsFromFilePath: args.writtenFilePath, agentIriList: ['https://example.org/a', 'https://example.org/nobody'] }, (missingErr) => {
			checkIncludes('an agent named that is not there is refused', missingErr, 'only 1 of the 2 agents named');
			checkEqual('and no file is left', fs.existsSync(missingFilePath), false);
		});
		makeEmptyAddressFile({ addressFilePath: inFolder('noSource.sqlite'), agentIriList: ['https://example.org/a'] }, (noSourceErr) => {
			checkIncludes('agents named with nowhere to take them from', noSourceErr, 'needs both');
		});
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, finish);
