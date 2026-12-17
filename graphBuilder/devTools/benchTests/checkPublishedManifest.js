'use strict';

// P6 and P5: a manifest published by the new program into an empty address file holds exactly the rows
// the reference file holds for that manifest. Every column of every row, except the time of publishing.
//
//     node devTools/benchTests/checkPublishedManifest.js --publishedFilePath=<the new file>
//         --referenceFilePath=<a copy of the reference file> --manifestRefId=<id>
//         --expectedBlockCount=98 --expectedDecisionBlockCount=62 [--publishedStatusPosition=0]
//
// It does not use the code under test for anything. It reads both files itself, read-only, and finds
// what the manifest should bring with it apart from the publisher: the decision blocks its blocks cite and
// the vectors its nodes point to, by a plain search of the block texts. The new file must hold those and
// nothing more: no row in any table that this check did not compare. With -manifestRowsOnly that last
// is not asked: the file holds other publishes too (a mapping layer's version, say), compared elsewhere;
// and only the agents the manifest brings are compared: its publisher, registration authority, the agents
// of its status rows, and the judges of any judge version holding a decision block it cites.
//
// --publishedStatusPosition says which of the reference's status rows the new file's one status row is
// compared with (0, the first: the status the manifest was published with). Its time and note are not compared.

const crypto = require('crypto');
const fs = require('fs');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');

const shownDifferenceCount = 8;

const { values, switches } = commandLineParser.getParameters();
const isManifestRowsOnly = Boolean(switches.manifestRowsOnly);
const valueOf = (name) => (values[name] || [])[0];
const [publishedFilePath, referenceFilePath, manifestRefId] = ['publishedFilePath', 'referenceFilePath', 'manifestRefId'].map(valueOf);
const [expectedBlockCount, expectedDecisionBlockCount] = ['expectedBlockCount', 'expectedDecisionBlockCount'].map((name) => Number(valueOf(name)));
const publishedStatusPosition = Number(valueOf('publishedStatusPosition') || 0);
if (
	![publishedFilePath, referenceFilePath].every((filePath) => filePath && fs.existsSync(filePath)) ||
	!manifestRefId ||
	!Number.isInteger(expectedBlockCount) ||
	!Number.isInteger(expectedDecisionBlockCount)
) {
	process.stderr.write(
		'give --publishedFilePath, --referenceFilePath, --manifestRefId, --expectedBlockCount and --expectedDecisionBlockCount\n',
	);
	process.exit(1);
}

const published = new Database(publishedFilePath, { readonly: true, fileMustExist: true });
const reference = new Database(referenceFilePath, { readonly: true, fileMustExist: true });

const differenceList = [];
const comparedCountByTable = {};
const tally = { rowCount: 0 };

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const isSameValue = (left, right) => (Buffer.isBuffer(left) && Buffer.isBuffer(right) ? left.equals(right) : left === right);

// Both lists, row by row in stored order, column by column. Columns left out are named.
const compareRowLists = ({ what, tableName, publishedRowList, referenceRowList, leftOutColumnList = [] }) => {
	comparedCountByTable[tableName] = (comparedCountByTable[tableName] || 0) + publishedRowList.length;
	tally.rowCount += referenceRowList.length;
	if (publishedRowList.length !== referenceRowList.length) {
		differenceList.push(`${what}: ${publishedRowList.length} rows published, ${referenceRowList.length} in the reference`);
	}
	const shorterLength = Math.min(publishedRowList.length, referenceRowList.length);
	for (let rowIndex = 0; rowIndex < shorterLength; rowIndex += 1) {
		const publishedRow = publishedRowList[rowIndex];
		const referenceRow = referenceRowList[rowIndex];
		const columnList = [...new Set([...Object.keys(publishedRow), ...Object.keys(referenceRow)])].filter(
			(columnName) => !leftOutColumnList.includes(columnName),
		);
		const differentColumn = columnList.find((columnName) => !isSameValue(publishedRow[columnName], referenceRow[columnName]));
		if (differentColumn) {
			const shown = (rowValue) => (Buffer.isBuffer(rowValue) ? `${rowValue.length} bytes` : JSON.stringify(rowValue)).slice(0, 120);
			differenceList.push(
				`${what} row ${rowIndex}: ${differentColumn} is ${shown(publishedRow[differentColumn])}, the reference has ${shown(referenceRow[differentColumn])}`,
			);
		}
	}
};

const readBoth = ({ statementText, valueList = [] }) => ({
	publishedRowList: published.prepare(statementText).all(...valueList),
	referenceRowList: reference.prepare(statementText).all(...valueList),
});

// --------------------------------------------------
// THE MANIFEST AND ITS MEMBERS

const manifestStatement = 'SELECT * FROM publishedManifests WHERE manifestRefId = ?';
compareRowLists({
	what: 'publishedManifests',
	tableName: 'publishedManifests',
	...readBoth({ statementText: manifestStatement, valueList: [manifestRefId] }),
	leftOutColumnList: ['publishedAt'],
});

const memberStatement = 'SELECT * FROM publishedManifestMembers WHERE manifestRefId = ? ORDER BY position';
const members = readBoth({ statementText: memberStatement, valueList: [manifestRefId] });
compareRowLists({ what: 'publishedManifestMembers', tableName: 'publishedManifestMembers', ...members });

const statusStatement = 'SELECT * FROM manifestStatusChanges WHERE manifestRefId = ? ORDER BY rowId';
const statuses = readBoth({ statementText: statusStatement, valueList: [manifestRefId] });
compareRowLists({
	what: 'manifestStatusChanges',
	tableName: 'manifestStatusChanges',
	publishedRowList: statuses.publishedRowList,
	referenceRowList: statuses.referenceRowList.slice(publishedStatusPosition, publishedStatusPosition + 1),
	leftOutColumnList: ['rowId', 'changedAt', 'note'],
});

const memberRefIdList = members.referenceRowList.map(({ schemaBlockRefId }) => schemaBlockRefId);
if (memberRefIdList.length !== expectedBlockCount) {
	differenceList.push(`blocks: the reference manifest has ${memberRefIdList.length}, expected ${expectedBlockCount}`);
}

// --------------------------------------------------
// THE BLOCKS, AND WHAT THEY BRING, FOUND BY A PLAIN SEARCH OF THEIR TEXT

const citationNeedle = Buffer.from('"decisionBlockHash"');
const citationPattern = /^"decisionBlockHash"\s*:\s*\[?\s*"([^"]*)"/;
const vectorNeedle = Buffer.from('"embeddingRef":"');

const searchText = ({ textBuffer, needle, readFound }) => {
	const foundList = [];
	for (let foundAt = textBuffer.indexOf(needle); foundAt !== -1; foundAt = textBuffer.indexOf(needle, foundAt + 1)) {
		foundList.push(readFound({ foundAt }));
	}
	return foundList;
};

const citedHashSet = new Set();
const vectorIdSet = new Set();

const blockStatement = 'SELECT refId, kind, subject, version, requiresJson, CAST(text AS BLOB) AS text, producedBy FROM schemaBlocks WHERE refId = ?';
memberRefIdList.forEach((schemaBlockRefId) => {
	const pair = readBoth({ statementText: blockStatement, valueList: [schemaBlockRefId] });
	compareRowLists({ what: `schemaBlocks ${schemaBlockRefId}`, tableName: 'schemaBlocks', ...pair });
	const textBuffer = pair.referenceRowList[0] && pair.referenceRowList[0].text;
	if (!textBuffer || sha256(textBuffer) !== schemaBlockRefId) {
		differenceList.push(`schemaBlocks ${schemaBlockRefId}: the reference text does not hash to its ID`);
		return;
	}
	searchText({
		textBuffer,
		needle: citationNeedle,
		readFound: ({ foundAt }) => {
			const matched = citationPattern.exec(textBuffer.toString('latin1', foundAt, foundAt + 120));
			return matched ? matched[1] : `unreadable at byte ${foundAt}`;
		},
	}).forEach((decisionBlockHash) => citedHashSet.add(decisionBlockHash));
	searchText({
		textBuffer,
		needle: vectorNeedle,
		readFound: ({ foundAt }) => {
			const start = foundAt + vectorNeedle.length;
			return textBuffer.toString('latin1', start, textBuffer.indexOf('"', start));
		},
	}).forEach((vectorId) => vectorIdSet.add(vectorId));
});

const citedHashList = [...citedHashSet].filter((decisionBlockHash) => /^[0-9a-f]{64}$/.test(decisionBlockHash));
if (citedHashList.length !== citedHashSet.size) {
	differenceList.push(`citations: ${citedHashSet.size - citedHashList.length} are not a decision block hash`);
}
if (citedHashList.length !== expectedDecisionBlockCount) {
	differenceList.push(`decision blocks cited: ${citedHashList.length}, expected ${expectedDecisionBlockCount}`);
}

// --------------------------------------------------
// THE DECISION BLOCKS AND THE VECTORS

const decisionStatement =
	'SELECT decisionSchemaBlockHash, pairKey, producerKind, CAST(frozenText AS BLOB) AS frozenText FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?';
citedHashList.forEach((decisionBlockHash) => {
	compareRowLists({
		what: `decisionSchemaBlocks ${decisionBlockHash}`,
		tableName: 'decisionSchemaBlocks',
		...readBoth({ statementText: decisionStatement, valueList: [decisionBlockHash] }),
	});
});

const vectorStatement = 'SELECT * FROM frozenVectors WHERE vectorId = ?';
[...vectorIdSet].forEach((vectorId) => {
	compareRowLists({ what: `frozenVectors ${vectorId}`, tableName: 'frozenVectors', ...readBoth({ statementText: vectorStatement, valueList: [vectorId] }) });
});

// --------------------------------------------------
// THE DERIVED ROWS OF EACH SOURCE, AND ITS "HAS BEEN INDEXED" LINE

const derivedTableListBySourceKind = {
	schemaBlock: { completenessTableName: 'derivedIndexedSources', tableList: ['derivedElementIndex', 'derivedHubCards', 'derivedAnswerEdges'], sourceColumnName: 'schemaBlockRefId' },
	schemaBlockDeclaredCorrespondences: { completenessTableName: 'derivedDeclaredCorrespondenceSources', tableList: ['derivedDeclaredCorrespondences'], sourceColumnName: 'schemaBlockRefId' },
	decisionBlock: { completenessTableName: 'derivedAssertionSources', tableList: ['derivedAssertionBlocks', 'derivedAssertions'], sourceColumnName: 'decisionBlockHash' },
	decisionBlockAbstentions: { completenessTableName: 'derivedAbstentionSources', tableList: ['derivedAbstentionRecords'], sourceColumnName: 'decisionBlockHash' },
};
const sourceIdentityListByKind = {
	schemaBlock: memberRefIdList,
	schemaBlockDeclaredCorrespondences: memberRefIdList,
	decisionBlock: citedHashList,
	decisionBlockAbstentions: citedHashList,
};

Object.entries(derivedTableListBySourceKind).forEach(([sourceKind, { completenessTableName, tableList, sourceColumnName }]) => {
	sourceIdentityListByKind[sourceKind].forEach((sourceIdentity) => {
		const lineStatement = `SELECT * FROM ${completenessTableName} WHERE sourceKind = ? AND sourceIdentity = ?`;
		compareRowLists({
			what: `${completenessTableName} ${sourceKind} ${sourceIdentity}`,
			tableName: completenessTableName,
			...readBoth({ statementText: lineStatement, valueList: [sourceKind, sourceIdentity] }),
		});
		tableList.forEach((tableName) => {
			const rowStatement = `SELECT * FROM ${tableName} WHERE ${sourceColumnName} = ? ORDER BY rowid`;
			compareRowLists({ what: `${tableName} ${sourceIdentity}`, tableName, ...readBoth({ statementText: rowStatement, valueList: [sourceIdentity] }) });
		});
	});
});

// --------------------------------------------------
// NOTHING MORE: every row of the new file was compared, the agents apart

const tableNameList = published
	.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('sqlite_sequence', 'agents')")
	.pluck()
	.all();
tableNameList.forEach((tableName) => {
	const heldCount = published.prepare(`SELECT count(*) FROM ${tableName}`).pluck().get();
	const comparedCount = comparedCountByTable[tableName] || 0;
	if (heldCount !== comparedCount && !isManifestRowsOnly) {
		differenceList.push(`${tableName}: the new file holds ${heldCount} rows, and ${comparedCount} were compared`);
	}
});
const manifestAgentStatement = `SELECT * FROM agents WHERE agentIri IN (
	SELECT publishedByAgentIri FROM publishedManifests WHERE manifestRefId = @manifestRefId
	UNION SELECT registrationAuthority FROM manifestStatusChanges WHERE manifestRefId = @manifestRefId
	UNION SELECT changedByAgentIri FROM manifestStatusChanges WHERE manifestRefId = @manifestRefId
	UNION SELECT versions.authorAgentIri FROM layerVersions AS versions, json_each(versions.memberListJson) AS member
		WHERE versions.layerKind = 'judge' AND json_extract(member.value, '$.decisionBlockHash') IN (
			SELECT citing.decisionBlockHash FROM derivedAnswerEdges AS citing JOIN publishedManifestMembers AS members ON members.schemaBlockRefId = citing.schemaBlockRefId WHERE members.manifestRefId = @manifestRefId
			UNION SELECT citing.decisionBlockHash FROM derivedDeclaredCorrespondences AS citing JOIN publishedManifestMembers AS members ON members.schemaBlockRefId = citing.schemaBlockRefId WHERE members.manifestRefId = @manifestRefId)
) ORDER BY agentIri`;
const agentStatement = isManifestRowsOnly ? manifestAgentStatement : 'SELECT * FROM agents ORDER BY rowid';
compareRowLists({ what: 'agents', tableName: 'agents', ...readBoth({ statementText: agentStatement, valueList: isManifestRowsOnly ? [{ manifestRefId }] : [] }) });

const sourceCount = memberRefIdList.length + citedHashList.length;
console.log(
	`${sourceCount} sources (${memberRefIdList.length} blocks, ${citedHashList.length} decision blocks), ${vectorIdSet.size} vectors, ${tally.rowCount} reference rows: ${differenceList.length} differences`,
);
differenceList.slice(0, shownDifferenceCount).forEach((differenceText) => console.log(`  ${differenceText}`));
console.log(differenceList.length === 0 ? 'pass' : 'FAILED');
process.exit(differenceList.length === 0 ? 0 : 1);
