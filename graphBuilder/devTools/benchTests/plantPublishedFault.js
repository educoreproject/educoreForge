'use strict';

// Plants one fault in a COPY of a published address file, so that checkPublishedManifest.js can be seen to
// fail on it. The file's triggers forbid changing a row, so this drops the triggers of the one table it
// changes: never run it on a file anyone reads. It refuses the real address file by name.
//
//     node devTools/benchTests/plantPublishedFault.js --addressFilePath=<a throwaway copy> --fault=<name>
//
// The faults: definitionLetter, missingVector, missingDecisionBlock, missingIndexedLine, swappedColumns.

const path = require('path');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');

const refusedFileNameList = ['uriContract.sqlite'];

const faultByName = {
	definitionLetter: {
		tableName: 'derivedElementIndex',
		plant: (database) => {
			const row = database.prepare("SELECT rowid, definitionText FROM derivedElementIndex WHERE length(definitionText) > 5 LIMIT 1").get();
			const changedText = `${row.definitionText.slice(0, 2)}${row.definitionText[2] === 'x' ? 'y' : 'x'}${row.definitionText.slice(3)}`;
			database.prepare('UPDATE derivedElementIndex SET definitionText = ? WHERE rowid = ?').run(changedText, row.rowid);
			return `one letter of the definition of element row ${row.rowid}`;
		},
	},
	missingVector: {
		tableName: 'frozenVectors',
		plant: (database) => {
			const { vectorId } = database.prepare('SELECT vectorId FROM frozenVectors ORDER BY vectorId LIMIT 1 OFFSET (SELECT count(*) / 2 FROM frozenVectors)').get();
			database.prepare('DELETE FROM frozenVectors WHERE vectorId = ?').run(vectorId);
			return `vector ${vectorId} removed`;
		},
	},
	missingDecisionBlock: {
		tableName: 'decisionSchemaBlocks',
		plant: (database) => {
			const { decisionSchemaBlockHash } = database.prepare('SELECT decisionSchemaBlockHash FROM decisionSchemaBlocks LIMIT 1').get();
			database.prepare('DELETE FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?').run(decisionSchemaBlockHash);
			return `decision block ${decisionSchemaBlockHash} removed`;
		},
	},
	missingIndexedLine: {
		tableName: 'derivedIndexedSources',
		plant: (database) => {
			const { sourceIdentity } = database.prepare("SELECT sourceIdentity FROM derivedIndexedSources WHERE sourceKind = 'schemaBlock' LIMIT 1").get();
			database.prepare("DELETE FROM derivedIndexedSources WHERE sourceKind = 'schemaBlock' AND sourceIdentity = ?").run(sourceIdentity);
			return `the indexed line of block ${sourceIdentity} removed`;
		},
	},
	swappedColumns: {
		tableName: 'derivedAnswerEdges',
		plant: (database) => {
			const row = database.prepare('SELECT rowid, hubName, subjectStandardName FROM derivedAnswerEdges WHERE hubName <> subjectStandardName LIMIT 1').get();
			database
				.prepare('UPDATE derivedAnswerEdges SET hubName = ?, subjectStandardName = ? WHERE rowid = ?')
				.run(row.subjectStandardName, row.hubName, row.rowid);
			return `hubName and subjectStandardName swapped in answer row ${row.rowid}`;
		},
	},
};

const { values } = commandLineParser.getParameters();
const [addressFilePath] = values.addressFilePath || [];
const [faultName] = values.fault || [];
const fault = faultByName[faultName];
if (!addressFilePath || !fault) {
	process.stderr.write(`give --addressFilePath and --fault, one of ${Object.keys(faultByName).join(', ')}\n`);
	process.exit(1);
}
if (refusedFileNameList.includes(path.basename(addressFilePath))) {
	process.stderr.write(`${addressFilePath} looks like the real address file; plant faults only in a copy with another name\n`);
	process.exit(1);
}

const database = new Database(addressFilePath, { fileMustExist: true });
// A decision block is referred to by its derived rows; the fault is exactly a block gone missing from under them.
database.pragma('foreign_keys = OFF');
// The triggers are put back afterwards, so that a reader which refuses a file without them still reads this one.
const triggerNameList = ['NoUpdate', 'NoDelete'].map((triggerSuffix) => `${fault.tableName}${triggerSuffix}`);
const triggerSqlList = triggerNameList.map((triggerName) =>
	database.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?").pluck().get(triggerName),
);
triggerNameList.forEach((triggerName) => database.exec(`DROP TRIGGER IF EXISTS ${triggerName}`));
const plantedText = fault.plant(database);
triggerSqlList.filter(Boolean).forEach((triggerSql) => database.exec(triggerSql));
database.close();
console.log(`planted ${faultName}: ${plantedText}`);
