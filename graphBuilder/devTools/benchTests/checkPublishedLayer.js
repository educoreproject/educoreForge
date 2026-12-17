'use strict';

// L2: mapping layer versions published by -publishLayer into a file hold exactly the rows the reference file
// holds for them: the version and its status at publication, its decision blocks (each pair, the whole set)
// with their assertion and no-match rows, its counts, its curated addresses, the completeness rows, and the
// agents. Every column, except the times of publishing. And nothing more: a row of the new file that this
// check did not compare fails it.
//
//     node devTools/benchTests/checkPublishedLayer.js --publishedFilePath=<new> --referenceFilePath=<a copy>
//         --layerNameList=rater-02,rater-04 [--plantFault=countOff|pairKeyLetter|missingCuratedRow] [-layerRowsOnly]
//
// --leftOutColumnList=sssomPath: more layerVersions columns not compared (a set published from a new temporary
// folder each time). publishedAt is never compared.
// -layerRowsOnly: the new file holds other things too (a published manifest, say); only the named layers' rows,
// their decision blocks and the agents are compared, and nothing else in it is asked about.
//
// It reads both files itself, read-only, with its own queries; it uses none of the code under test. A planted
// fault changes what is read from the new file, never the file: each must end in FAILED.

const fs = require('fs');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');

const shownDifferenceCount = 8;
const { values, switches } = commandLineParser.getParameters();
const isLayerRowsOnly = Boolean(switches.layerRowsOnly);
const leftOutVersionColumnList = ['publishedAt', ...(values.leftOutColumnList || [])];
const valueOf = (name) => (values[name] || [])[0];
const publishedFilePath = valueOf('publishedFilePath');
const referenceFilePath = valueOf('referenceFilePath');
const layerNameList = values.layerNameList || [];
const plantFault = valueOf('plantFault');

const faultByName = {
	countOff: ({ tableName, rowList }) => tableName === 'derivedLayerVersionCounts' && rowList.length && (rowList[0] = { ...rowList[0], rowCount: rowList[0].rowCount + 1 }),
	pairKeyLetter: ({ tableName, rowList }) => tableName === 'decisionSchemaBlocks' && rowList.length && (rowList[0] = { ...rowList[0], pairKey: `${rowList[0].pairKey}x` }),
	missingCuratedRow: ({ tableName, rowList }) => tableName === 'derivedCuratedAssertionIds' && rowList.pop(),
};

if (![publishedFilePath, referenceFilePath].every((filePath) => filePath && fs.existsSync(filePath)) || layerNameList.length === 0 || (plantFault && !faultByName[plantFault])) {
	process.stderr.write(`give --publishedFilePath, --referenceFilePath and --layerNameList, and --plantFault only as one of ${Object.keys(faultByName).join(', ')}\n`);
	process.exit(1);
}

const published = new Database(publishedFilePath, { readonly: true, fileMustExist: true });
const reference = new Database(referenceFilePath, { readonly: true, fileMustExist: true });
const differenceList = [];
const comparedCountByTable = {};
const tally = { rowCount: 0 };

const readBoth = ({ tableName, whereText, valueList }) => {
	const statementText = `SELECT * FROM ${tableName} WHERE ${whereText} ORDER BY rowid`;
	const publishedRowList = published.prepare(statementText).all(...valueList);
	if (plantFault) {
		faultByName[plantFault]({ tableName, rowList: publishedRowList });
	}
	return { publishedRowList, referenceRowList: reference.prepare(statementText).all(...valueList) };
};

const compare = ({ what, tableName, whereText, valueList, leftOutColumnList = [] }) => {
	const { publishedRowList, referenceRowList } = readBoth({ tableName, whereText, valueList });
	comparedCountByTable[tableName] = (comparedCountByTable[tableName] || 0) + publishedRowList.length;
	tally.rowCount += referenceRowList.length;
	if (publishedRowList.length !== referenceRowList.length) {
		differenceList.push(`${what}: ${publishedRowList.length} rows published, ${referenceRowList.length} in the reference`);
	}
	publishedRowList.slice(0, referenceRowList.length).forEach((publishedRow, rowIndex) => {
		const referenceRow = referenceRowList[rowIndex];
		const differentColumn = Object.keys(referenceRow).filter((columnName) => !leftOutColumnList.includes(columnName)).find((columnName) => publishedRow[columnName] !== referenceRow[columnName]);
		if (differentColumn) {
			differenceList.push(`${what} row ${rowIndex}: ${differentColumn} is ${JSON.stringify(publishedRow[differentColumn]).slice(0, 100)}, the reference has ${JSON.stringify(referenceRow[differentColumn]).slice(0, 100)}`);
		}
	});
};

const blockHashSet = new Set();
layerNameList.forEach((layerName) => {
	const where = { whereText: 'layerKey = ?', valueList: [layerName] };
	compare({ what: `layerVersions ${layerName}`, tableName: 'layerVersions', ...where, leftOutColumnList: leftOutVersionColumnList });
	compare({ what: `layerStatusChanges ${layerName}`, tableName: 'layerStatusChanges', whereText: "layerKey = ? AND statusChangeKind = 'atPublication'", valueList: [layerName], leftOutColumnList: ['rowId', 'changedAt'] });
	compare({ what: `derivedLayerVersionCounts ${layerName}`, tableName: 'derivedLayerVersionCounts', ...where });
	compare({ what: `derivedCuratedAssertionIds ${layerName}`, tableName: 'derivedCuratedAssertionIds', ...where });
	reference
		.prepare('SELECT versionTag, memberListJson, wholeSetBlockJson FROM layerVersions WHERE layerKey = ?')
		.all(layerName)
		.forEach(({ versionTag, memberListJson, wholeSetBlockJson }) => {
			JSON.parse(memberListJson).forEach(({ decisionBlockHash }) => blockHashSet.add(decisionBlockHash));
			if (wholeSetBlockJson) {
				blockHashSet.add(JSON.parse(wholeSetBlockJson).decisionBlockHash);
			}
			const sourceIdentity = `${layerName}\u0000${versionTag}`;
			compare({ what: `derivedIndexedSources layerVersion ${layerName}/${versionTag}`, tableName: 'derivedIndexedSources', whereText: "sourceKind = 'layerVersion' AND sourceIdentity = ?", valueList: [sourceIdentity] });
			compare({ what: `derivedAssertionSources curatedVersion ${layerName}/${versionTag}`, tableName: 'derivedAssertionSources', whereText: "sourceKind = 'curatedVersion' AND sourceIdentity = ?", valueList: [sourceIdentity] });
		});
});

[...blockHashSet].sort().forEach((decisionBlockHash) => {
	const short = decisionBlockHash.slice(0, 12);
	compare({ what: `decisionSchemaBlocks ${short}`, tableName: 'decisionSchemaBlocks', whereText: 'decisionSchemaBlockHash = ?', valueList: [decisionBlockHash] });
	['derivedAssertionBlocks', 'derivedAssertions', 'derivedAbstentionRecords'].forEach((tableName) =>
		compare({ what: `${tableName} ${short}`, tableName, whereText: 'decisionBlockHash = ?', valueList: [decisionBlockHash] }),
	);
	compare({ what: `derivedAssertionSources ${short}`, tableName: 'derivedAssertionSources', whereText: "sourceKind = 'decisionBlock' AND sourceIdentity = ?", valueList: [decisionBlockHash] });
	compare({ what: `derivedAbstentionSources ${short}`, tableName: 'derivedAbstentionSources', whereText: 'sourceIdentity = ?', valueList: [decisionBlockHash] });
});

// every agent of the new file, as the reference has it
published
	.prepare('SELECT agentIri FROM agents ORDER BY rowid')
	.pluck()
	.all()
	.forEach((agentIri) => compare({ what: `agents ${agentIri}`, tableName: 'agents', whereText: 'agentIri = ?', valueList: [agentIri] }));

// nothing in the new file left uncompared
published
	.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' ORDER BY name")
	.pluck()
	.all()
	.forEach((tableName) => {
		const heldCount = published.prepare(`SELECT count(*) FROM ${tableName}`).pluck().get();
		if (heldCount !== (comparedCountByTable[tableName] || 0) && !plantFault && !isLayerRowsOnly) {
			differenceList.push(`${tableName}: ${heldCount} rows in the new file, ${comparedCountByTable[tableName] || 0} compared`);
		}
	});

published.close();
reference.close();
if (plantFault) {
	process.stdout.write(`planted ${plantFault}\n`);
}
process.stdout.write(`${layerNameList.length} layers, ${blockHashSet.size} decision blocks, ${tally.rowCount} reference rows: ${differenceList.length} differences\n`);
differenceList.slice(0, shownDifferenceCount).forEach((differenceText) => process.stdout.write(`  ${differenceText}\n`));
process.stdout.write(differenceList.length ? 'FAILED\n' : 'pass\n');
process.exitCode = differenceList.length ? 1 : 0;
