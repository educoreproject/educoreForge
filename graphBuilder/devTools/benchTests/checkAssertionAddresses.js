'use strict';

// Writes again the address of every machine-made decision in a copy of the published address file, with
// the program's own address module, and compares it with the one published. All must be the same.
//
//     node devTools/benchTests/checkAssertionAddresses.js --addressFilePath=<copy>
//
// A decision with a match is a link: its node, its relation, the other node. A decision with no match
// has an address too, with noMatchPredicate and noMatchObject. Exits with 1 if any differs.

const fs = require('fs');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');
const {
	writeAssertionId,
	writePredicateAddress,
	noMatchPredicate,
	noMatchObjectAddress,
} = require('../../frameworkLib/addresses/writeAssertionId');

const { values } = commandLineParser.getParameters();
const [addressFilePath] = values.addressFilePath || [];
if (!addressFilePath || !fs.existsSync(addressFilePath)) {
	process.stderr.write('give --addressFilePath, a copy of the published address file\n');
	process.exit(1);
}

const database = new Database(addressFilePath, { readonly: true, fileMustExist: true });
const rowList = database.prepare(
	`SELECT a.decisionBlockHash, a.subjectStableId, a.assertionId, a.assertionRecordJson, r.abstentionRecordJson
	FROM derivedAssertions a
	JOIN derivedAssertionBlocks b ON b.decisionBlockHash = a.decisionBlockHash
	LEFT JOIN derivedAbstentionRecords r ON r.decisionBlockHash = a.decisionBlockHash AND r.rowOrdinal = a.rowOrdinal
	WHERE b.blockForm = 'machine'
	ORDER BY a.rowid`,
);

// --------------------------------------------------
// ONE ADDRESS AGAIN

const linkParts = ({ subjectStableId, assertionRecordJson }) => {
	const record = JSON.parse(assertionRecordJson);
	return {
		record,
		predicate: record.predicate,
		toNode: { sourceName: record.objectSource, version: record.objectVersion, stableId: record.objectStableId },
	};
};

const noMatchParts = ({ abstentionRecordJson }) => {
	const record = JSON.parse(abstentionRecordJson);
	return { record, predicate: noMatchPredicate, toNode: { stableId: noMatchObjectAddress } };
};

const writeAgain = (row) => {
	const { record, predicate, toNode } = row.assertionRecordJson === null ? noMatchParts(row) : linkParts(row);
	const { error, predicateAddress } = writePredicateAddress({ predicate });
	if (error) {
		return { error };
	}
	const fromNode = { sourceName: record.subjectSource, version: record.subjectVersion, stableId: row.subjectStableId };
	return { assertionId: writeAssertionId({ decisionBlockHash: row.decisionBlockHash, fromNode, predicateAddress, toNode }) };
};

// --------------------------------------------------
// ALL OF THEM

const mostShown = 5;
const countByKind = { link: 0, noMatch: 0 };
let sameCount = 0;
const differentList = [];

for (const row of rowList.iterate()) {
	countByKind[row.assertionRecordJson === null ? 'noMatch' : 'link'] += 1;
	const { error, assertionId } = row.assertionRecordJson === null && row.abstentionRecordJson === null
		? { error: 'neither a record nor a no-match record' }
		: writeAgain(row);
	if (!error && assertionId === row.assertionId) {
		sameCount += 1;
	} else {
		differentList.push(`${row.subjectStableId}: ${error || `published ${row.assertionId}, written ${assertionId}`}`);
	}
}
database.close();

differentList.slice(0, mostShown).forEach((line) => process.stdout.write(`  ${line}\n`));
const total = countByKind.link + countByKind.noMatch;
process.stdout.write(`${total} addresses (${countByKind.link} links, ${countByKind.noMatch} no match): ${sameCount} the same, ${differentList.length} different\n`);
process.exitCode = total > 0 && differentList.length === 0 ? 0 : 1;
