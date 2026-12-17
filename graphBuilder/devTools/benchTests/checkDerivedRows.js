'use strict';

// Works out the derived rows of a manifest's blocks, and of the decision blocks they cite, with the
// program's own modules, reading each text from the working database; and compares them, row for
// row and column for column, with the rows of a copy of the published address file.
//
//     P4, every block:  node devTools/benchTests/checkDerivedRows.js --databaseFilePath=<working copy>
//                           --addressFilePath=<copy> --manifestRefId=<id>
//                           --expectedBlockCount=98 --expectedDecisionBlockCount=62
//     P3, one pair:     add --standardKey=<key> --otherStandardKey=<key>: that standard's base block,
//                       the relationship block of the two, and the decision blocks it cites
//                       (--expectedBlockCount=2 --expectedDecisionBlockCount=1 for case and ceds)
//     a planted fault:  add --plantFault=definitionLetter|missingRow|swappedColumns|missingIndexedLine|forgottenCitation;
//                       the check must then fail
//
// Which decision blocks are cited is found twice: by the code under test, and here by a plain
// search of each block's bytes for "decisionBlockHash". The two must agree, and every block either
// finds is compared, so a citation the code forgets fails the check instead of going unseen.
//
// The names of a relationship block's two standards come, as when publishing, from element rows:
// the ones worked out here when their base block is among those checked, else the address file's.
// Exits with 1 if anything differs.

const fs = require('fs');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../../frameworkLib/stores/stores');
const { schemaBlockRows, decisionBlockRows } = require('../../toolLib/publishing/lib/derivedRows/derivedRows');
const { plantFault } = require('./lib/plantDerivedRowFault');

const { values } = commandLineParser.getParameters();
const valueOf = (name) => (values[name] || [])[0];
const [databaseFilePath, addressFilePath, manifestRefId] = ['databaseFilePath', 'addressFilePath', 'manifestRefId'].map(valueOf);
const [standardKey, otherStandardKey, plantedFaultName] = ['standardKey', 'otherStandardKey', 'plantFault'].map(valueOf);
const [expectedBlockCount, expectedDecisionBlockCount] = ['expectedBlockCount', 'expectedDecisionBlockCount'].map((name) => Number(valueOf(name)));
if (
	!databaseFilePath ||
	!addressFilePath ||
	!fs.existsSync(addressFilePath) ||
	!manifestRefId ||
	!standardKey !== !otherStandardKey ||
	!Number.isInteger(expectedBlockCount) ||
	!Number.isInteger(expectedDecisionBlockCount)
) {
	process.stderr.write(
		'give --databaseFilePath, --addressFilePath, --manifestRefId, --expectedBlockCount and --expectedDecisionBlockCount, and --standardKey with --otherStandardKey or neither\n',
	);
	process.exit(1);
}

const addressFile = new Database(addressFilePath, { readonly: true, fileMustExist: true });

// --------------------------------------------------
// WHAT THE ADDRESS FILE HOLDS

const storedRowsBySourceTable = {
	elementRowList: { tableName: 'derivedElementIndex', sourceColumn: 'schemaBlockRefId' },
	hubCardRowList: { tableName: 'derivedHubCards', sourceColumn: 'schemaBlockRefId' },
	answerEdgeRowList: { tableName: 'derivedAnswerEdges', sourceColumn: 'schemaBlockRefId' },
	declaredCorrespondenceRowList: { tableName: 'derivedDeclaredCorrespondences', sourceColumn: 'schemaBlockRefId' },
	blockFormRowList: { tableName: 'derivedAssertionBlocks', sourceColumn: 'decisionBlockHash' },
	assertionRowList: { tableName: 'derivedAssertions', sourceColumn: 'decisionBlockHash' },
	abstentionRowList: { tableName: 'derivedAbstentionRecords', sourceColumn: 'decisionBlockHash' },
};

const indexedLineByCompleteness = {
	schemaBlock: { tableName: 'derivedIndexedSources', sourceKind: 'schemaBlock', countedList: ['elementRowList', 'hubCardRowList', 'answerEdgeRowList'] },
	declaredCorrespondences: {
		tableName: 'derivedDeclaredCorrespondenceSources',
		sourceKind: 'schemaBlockDeclaredCorrespondences',
		countedList: ['declaredCorrespondenceRowList'],
	},
	decisionBlock: { tableName: 'derivedAssertionSources', sourceKind: 'decisionBlock', countedList: ['blockFormRowList', 'assertionRowList'] },
	decisionBlockAbstentions: { tableName: 'derivedAbstentionSources', sourceKind: 'decisionBlockAbstentions', countedList: ['abstentionRowList'] },
};

const storedRowsOf = ({ listName, sourceIdentity }) => {
	const { tableName, sourceColumn } = storedRowsBySourceTable[listName];
	return addressFile.prepare(`SELECT * FROM ${tableName} WHERE ${sourceColumn} = ? ORDER BY rowid`).all(sourceIdentity);
};

const storedCountOf = ({ completenessName, sourceIdentity }) => {
	const { tableName, sourceKind } = indexedLineByCompleteness[completenessName];
	const row = addressFile.prepare(`SELECT derivedRowCount FROM ${tableName} WHERE sourceKind = ? AND sourceIdentity = ?`).get(sourceKind, sourceIdentity);
	return row ? row.derivedRowCount : 'no line';
};

const storedStandardNamesOf = ({ standardKey: key, standardVersion }) =>
	addressFile
		.prepare('SELECT DISTINCT standardName FROM derivedElementIndex WHERE standardKey = ? AND standardVersion = ?')
		.all(key, standardVersion)
		.map(({ standardName }) => standardName);

// --------------------------------------------------
// COMPARING

const tally = { sourceCount: 0, rowCount: 0, differentList: [] };
const mostShown = 6;

const rowTextOf = ({ row, columnList }) => JSON.stringify(columnList.map((columnName) => row[columnName]));

const compareRows = ({ listName, sourceIdentity, madeRowList }) => {
	const storedRowList = storedRowsOf({ listName, sourceIdentity });
	const columnList = storedRowList.length ? Object.keys(storedRowList[0]) : madeRowList.length ? Object.keys(madeRowList[0]) : [];
	tally.rowCount += storedRowList.length;
	const rowCount = Math.max(storedRowList.length, madeRowList.length);
	for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
		const madeRow = madeRowList[rowIndex];
		const storedRow = storedRowList[rowIndex];
		const sameColumns = madeRow && Object.keys(madeRow).join() === columnList.join();
		if (!madeRow || !storedRow || !sameColumns || rowTextOf({ row: madeRow, columnList }) !== rowTextOf({ row: storedRow, columnList })) {
			const differentColumn = madeRow && storedRow && columnList.find((columnName) => madeRow[columnName] !== storedRow[columnName]);
			tally.differentList.push(
				`${storedRowsBySourceTable[listName].tableName} ${sourceIdentity} row ${rowIndex + 1}: ` +
					(!madeRow ? 'not made' : !storedRow ? 'not published' : !sameColumns ? `columns ${Object.keys(madeRow).join()}` : `column ${differentColumn}: made ${JSON.stringify(madeRow[differentColumn])}, published ${JSON.stringify(storedRow[differentColumn])}`),
			);
			return;
		}
	}
};

const compareIndexedLine = ({ completenessName, sourceIdentity, rowListByName }) => {
	const madeCount = indexedLineByCompleteness[completenessName].countedList.reduce((soFar, listName) => soFar + rowListByName[listName].length, 0);
	const storedCount = storedCountOf({ completenessName, sourceIdentity });
	const plantedCount = plantedFaultName === 'missingIndexedLine' && completenessName === 'schemaBlock' && tally.sourceCount === 1 ? 'no line' : madeCount;
	if (plantedCount !== storedCount) {
		tally.differentList.push(`${indexedLineByCompleteness[completenessName].tableName} ${sourceIdentity}: made ${plantedCount}, published ${storedCount}`);
	}
};

const compareSource = ({ sourceIdentity, rowListByName, completenessNameList }) => {
	tally.sourceCount += 1;
	const plantedRowListByName = tally.sourceCount === 1 && plantedFaultName ? plantFault({ plantedFaultName, rowListByName }) : rowListByName;
	Object.keys(plantedRowListByName).forEach((listName) => compareRows({ listName, sourceIdentity, madeRowList: plantedRowListByName[listName] }));
	completenessNameList.forEach((completenessName) => compareIndexedLine({ completenessName, sourceIdentity, rowListByName }));
};

// --------------------------------------------------
// THE CITED DECISION BLOCKS, FOUND APART FROM THE CODE

const citationNeedle = Buffer.from('"decisionBlockHash"');
const citationPattern = /^"decisionBlockHash"\s*:\s*\[?\s*"([^"]*)"\s*(,?)/;

const citedHashListByBytes = ({ blockBuffer }) => {
	const hashList = [];
	for (let foundAt = blockBuffer.indexOf(citationNeedle); foundAt !== -1; foundAt = blockBuffer.indexOf(citationNeedle, foundAt + 1)) {
		const matched = citationPattern.exec(blockBuffer.toString('latin1', foundAt, foundAt + 120));
		// a list of more than one would be read in part; publishing refuses it, and so does this
		hashList.push(!matched ? `unreadable at byte ${foundAt}` : matched[2] ? `more than one at byte ${foundAt}` : matched[1]);
	}
	return hashList;
};

const compareCitations = ({ codeHashSet, byteHashSet }) => {
	const missedByCode = [...byteHashSet].filter((hash) => !codeHashSet.has(hash));
	const notInBytes = [...codeHashSet].filter((hash) => !byteHashSet.has(hash));
	missedByCode.forEach((hash) => tally.differentList.push(`cited decision block ${hash}: in the bytes, not found by the code`));
	notInBytes.forEach((hash) => tally.differentList.push(`cited decision block ${hash}: found by the code, not in the bytes`));
};

const compareCount = ({ what, counted, expected }) => {
	if (counted !== expected) {
		tally.differentList.push(`${what}: ${counted}, expected ${expected}`);
	}
};

// --------------------------------------------------
// THE BLOCKS

const headerOf = ({ blockBuffer }) => JSON.parse(blockBuffer.toString('utf8', 0, blockBuffer.indexOf(10)));

const isChosen = ({ header }) => {
	if (!standardKey) {
		return true;
	}
	const pairKeyList = [header.pairA, header.pairB].sort().join();
	return header.standardKey === standardKey || pairKeyList === [standardKey, otherStandardKey].sort().join();
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	openStores({ databaseFilePath }, (err, stores) => next(err, { ...args, stores }));
});

taskList.push((args, next) => {
	args.stores.getManifest({ manifestId: manifestRefId }, (err, manifest) => next(err, { ...args, manifest }));
});

// Base blocks first, so that their element rows can name the relationship blocks' standards.
taskList.push((args, next) => {
	const kindOrder = { standardBase: 0 };
	const memberList = [...args.manifest.memberList].sort((left, right) => (kindOrder[left.blockType] ?? 1) - (kindOrder[right.blockType] ?? 1));
	const namesByKeyAndVersion = new Map();
	const citedHashSet = new Set();
	const byteHashSet = new Set();
	let chosenCount = 0;
	const blockTaskList = new taskListPlus();
	memberList.forEach(({ schemaBlockRefId }) => {
		blockTaskList.push((blockArgs, nextBlock) => {
			args.stores.getBlock({ schemaBlockRefId }, (err, { blockBuffer } = {}) => {
				if (err) {
					nextBlock(err);
					return;
				}
				const header = headerOf({ blockBuffer });
				if (!isChosen({ header })) {
					nextBlock('', blockArgs);
					return;
				}
				chosenCount += 1;
				citedHashListByBytes({ blockBuffer }).forEach((hash) => byteHashSet.add(hash));
				const standardNameByStandardKey = {};
				[[header.pairA, header.pairAVersion], [header.pairB, header.pairBVersion]].forEach(([key, version]) => {
					const made = namesByKeyAndVersion.get(`${key}@${version}`);
					const nameList = made ? [...made] : storedStandardNamesOf({ standardKey: key, standardVersion: String(version) });
					if (nameList.length === 1) {
						standardNameByStandardKey[key] = nameList[0];
					}
				});
				const made = schemaBlockRows({ schemaBlockRefId, blockBuffer, standardNameByStandardKey });
				if (made.error) {
					nextBlock(made.error);
					return;
				}
				// The cited hashes and the vectors' IDs are lists the program gathers, not rows: they have no table.
				const { citedDecisionBlockHashList, embeddingRefList, ...rowListByName } = made;
				delete rowListByName.error;
				made.elementRowList.forEach(({ standardKey: key, standardVersion, standardName }) => {
					const nameSet = namesByKeyAndVersion.get(`${key}@${standardVersion}`) || new Set();
					namesByKeyAndVersion.set(`${key}@${standardVersion}`, nameSet.add(standardName));
				});
				citedDecisionBlockHashList.forEach((hash) => citedHashSet.add(hash));
				compareSource({ sourceIdentity: schemaBlockRefId, rowListByName, completenessNameList: ['schemaBlock', 'declaredCorrespondences'] });
				console.log(`${header.blockType} ${schemaBlockRefId.slice(0, 12)}: ${Object.values(rowListByName).reduce((soFar, list) => soFar + list.length, 0)} rows`);
				nextBlock('', blockArgs);
			});
		});
	});
	pipeRunner(blockTaskList.getList(), {}, (err) => {
		if (plantedFaultName === 'forgottenCitation') {
			citedHashSet.delete([...citedHashSet][0]);
		}
		compareCount({ what: 'blocks checked', counted: chosenCount, expected: expectedBlockCount });
		compareCitations({ codeHashSet: citedHashSet, byteHashSet });
		const citedHashList = [...new Set([...citedHashSet, ...byteHashSet])].filter((hash) => /^[0-9a-f]{64}$/.test(hash));
		compareCount({ what: 'decision blocks checked', counted: citedHashList.length, expected: expectedDecisionBlockCount });
		next(err, { ...args, citedHashList });
	});
});

taskList.push((args, next) => {
	const decisionTaskList = new taskListPlus();
	args.citedHashList.forEach((decisionBlockHash) => {
		decisionTaskList.push((decisionArgs, nextDecision) => {
			args.stores.getDecisions({ decisionBlockHash }, (err, { decisionBuffer } = {}) => {
				if (err) {
					nextDecision(err);
					return;
				}
				const made = decisionBlockRows({ decisionBlockHash, decisionBuffer });
				if (made.error) {
					nextDecision(made.error);
					return;
				}
				const rowListByName = { blockFormRowList: [made.blockFormRow], assertionRowList: made.assertionRowList, abstentionRowList: made.abstentionRowList };
				compareSource({ sourceIdentity: decisionBlockHash, rowListByName, completenessNameList: ['decisionBlock', 'decisionBlockAbstentions'] });
				console.log(`decision block ${decisionBlockHash.slice(0, 12)} (${made.blockFormRow.blockForm}): ${made.assertionRowList.length} assertions`);
				nextDecision('', decisionArgs);
			});
		});
	});
	pipeRunner(decisionTaskList.getList(), {}, (err) => next(err, args));
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (args && args.stores) {
		args.stores.close();
	}
	if (err) {
		console.error(`checkDerivedRows: ${err}`);
		process.exitCode = 1;
		return;
	}
	console.log(`${tally.sourceCount} sources, ${tally.rowCount} published rows: ${tally.differentList.length} differences`);
	tally.differentList.slice(0, mostShown).forEach((line) => console.log(`  ${line}`));
	console.log(tally.differentList.length || tally.sourceCount === 0 ? 'FAILED' : 'pass');
	process.exitCode = tally.differentList.length || tally.sourceCount === 0 ? 1 : 0;
});
