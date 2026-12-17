'use strict';

// L1: the derived rows of every published mapping layer version, worked out again by the publishing
// tool's own modules, equal the rows the address file holds, column for column.
//
//     node devTools/benchTests/checkLayerRows.js --addressFilePath=<a copy> --expectedVersionCount=14
//         [--plantFault=countOff|addressLetter|missingRow|swappedOrder]
//
// It reads the file read-only: each layerVersions row, the decision blocks it names, and the stored
// derivedLayerVersionCounts and derivedCuratedAssertionIds rows. The version's OWN standard and hub lists
// are used, so a later version of a layer cannot change an earlier one's rows. A planted fault changes the
// worked-out rows, never the file: each must end in FAILED.

const fs = require('fs');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');
const { layerVersionCountRows, curatedAssertionIdRows } = require('../../toolLib/publishing/lib/derivedRows/derivedRows');
const { curatedContentIdBasis } = require('../../toolLib/publishing/lib/derivedRows/derivedRowRules.json');

const shownDifferenceCount = 6;

const { values } = commandLineParser.getParameters();
const valueOf = (name) => (values[name] || [])[0];
const addressFilePath = valueOf('addressFilePath');
const expectedVersionCount = Number(valueOf('expectedVersionCount'));
const plantFault = valueOf('plantFault');

const faultByName = {
	countOff: ({ countRowList }) => {
		countRowList[0].mappedCount += 1;
	},
	addressLetter: ({ curatedRowList }) => {
		const row = curatedRowList[0];
		row.assertionId = `${row.assertionId.slice(0, -1)}${row.assertionId.endsWith('0') ? '1' : '0'}`;
	},
	missingRow: ({ countRowList }) => {
		countRowList.pop();
	},
	swappedOrder: ({ countRowList }) => {
		[countRowList[0], countRowList[1]] = [countRowList[1], countRowList[0]];
	},
};

if (!addressFilePath || !fs.existsSync(addressFilePath) || !Number.isInteger(expectedVersionCount) || (plantFault && !faultByName[plantFault])) {
	process.stderr.write(`give --addressFilePath and --expectedVersionCount, and --plantFault only as one of ${Object.keys(faultByName).join(', ')}\n`);
	process.exit(1);
}

const addressFile = new Database(addressFilePath, { readonly: true, fileMustExist: true });
const differenceList = [];
const frozenTextOf = addressFile.prepare('SELECT frozenText FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?').pluck();

const versionRowList = addressFile.prepare('SELECT * FROM layerVersions ORDER BY rowid').all();
const madeCountRowList = [];
const madeCuratedRowList = [];
const leftOutList = [];

versionRowList.forEach((versionRow) => {
	const { layerKey, versionTag } = versionRow;
	const memberList = JSON.parse(versionRow.memberListJson);
	const hubList = JSON.parse(versionRow.hubListJson);
	const frozenTextByHash = Object.fromEntries(memberList.map(({ decisionBlockHash }) => [decisionBlockHash, frozenTextOf.get(decisionBlockHash)]));
	const counted = layerVersionCountRows({ layerKey, versionTag, hubList, memberList, frozenTextByHash });
	if (counted.error) {
		differenceList.push(counted.error);
		return;
	}
	madeCountRowList.push(...counted.countRowList);
	const wholeSetBlock = versionRow.wholeSetBlockJson === null ? undefined : JSON.parse(versionRow.wholeSetBlockJson);
	if (versionRow.contentIdBasis !== curatedContentIdBasis || wholeSetBlock === undefined) {
		return;
	}
	const { decisionBlockHash } = wholeSetBlock;
	const curated = curatedAssertionIdRows({
		layerKey,
		versionTag,
		decisionBlockHash,
		frozenText: frozenTextOf.get(decisionBlockHash) || '',
		standardList: JSON.parse(versionRow.standardListJson),
		hubList,
	});
	if (curated.error) {
		differenceList.push(curated.error);
		return;
	}
	madeCuratedRowList.push(...curated.curatedAssertionIdRowList);
	leftOutList.push(...curated.leftOutRowList.map(({ rowOrdinal, why }) => `${layerKey}/${versionTag} row ${rowOrdinal}: ${why}`));
});

if (plantFault) {
	faultByName[plantFault]({ countRowList: madeCountRowList, curatedRowList: madeCuratedRowList });
	process.stdout.write(`planted ${plantFault}\n`);
}

// Rows as text, in a fixed column order, sorted: the table's order of insertion is not part of what is compared.
const textListOf = ({ rowList, columnList }) => rowList.map((row) => JSON.stringify(columnList.map((columnName) => row[columnName]))).sort();

const compareTable = ({ tableName, madeRowList }) => {
	const storedRowList = addressFile.prepare(`SELECT * FROM ${tableName} ORDER BY rowid`).all();
	const columnList = Object.keys(storedRowList[0] || madeRowList[0] || {});
	const madeTextList = textListOf({ rowList: madeRowList, columnList });
	const storedTextList = textListOf({ rowList: storedRowList, columnList });
	const storedTextSet = new Set(storedTextList);
	const madeTextSet = new Set(madeTextList);
	madeTextList.filter((rowText) => !storedTextSet.has(rowText)).forEach((rowText) => differenceList.push(`${tableName}: worked out, not stored: ${rowText}`));
	storedTextList.filter((rowText) => !madeTextSet.has(rowText)).forEach((rowText) => differenceList.push(`${tableName}: stored, not worked out: ${rowText}`));
	// and in the order they were stored: versions in the order published, each version's rows in the order made
	const inOrder = (rowList) => rowList.map((row) => JSON.stringify(columnList.map((columnName) => row[columnName])));
	const madeInOrder = inOrder(madeRowList);
	const firstOutOfOrder = inOrder(storedRowList).findIndex((rowText, rowIndex) => rowText !== madeInOrder[rowIndex]);
	if (firstOutOfOrder !== -1 && madeTextList.length === storedTextList.length) {
		differenceList.push(`${tableName}: the same rows in another order, first at stored row ${firstOutOfOrder}`);
	}
	return { madeCount: madeRowList.length, storedCount: storedRowList.length };
};

if (versionRowList.length !== expectedVersionCount) {
	differenceList.push(`${versionRowList.length} layer versions, ${expectedVersionCount} expected`);
}
const counts = compareTable({ tableName: 'derivedLayerVersionCounts', madeRowList: madeCountRowList });
const curatedIds = compareTable({ tableName: 'derivedCuratedAssertionIds', madeRowList: madeCuratedRowList });
addressFile.close();

process.stdout.write(
	`${versionRowList.length} layer versions; derivedLayerVersionCounts ${counts.madeCount} worked out, ${counts.storedCount} stored; derivedCuratedAssertionIds ${curatedIds.madeCount} worked out, ${curatedIds.storedCount} stored: ${differenceList.length} differences\n`,
);
process.stdout.write(`${leftOutList.length} curated rows get no address, as published${leftOutList.length ? `, among them ${leftOutList.slice(0, 3).join('; ')}` : ''}\n`);
differenceList.slice(0, shownDifferenceCount).forEach((differenceText) => process.stdout.write(`  ${differenceText.slice(0, 300)}\n`));
process.stdout.write(differenceList.length ? 'FAILED\n' : 'pass\n');
process.exitCode = differenceList.length ? 1 : 0;
