'use strict';

// Runs the validators on the real things in a copy of the database: the gold's blocks, every manifest,
// every judge answer, every embedding and every saved record of decisions. All of them must pass.
//
//     node devTools/benchTests/validateGold.js <database> [--structure=<name>]
//
// Exits with 1 if anything has a problem.

const fs = require('fs');
const Database = require('better-sqlite3');
const { blockKindList } = require('../../frameworkLib/validators/lib/blockKinds');
const { validateBlock } = require('../../frameworkLib/validators/lib/validateBlock');
const { describeProblems } = require('../../frameworkLib/validators/lib/problemList');
const { blockList: goldBlockList } = require('../gold/goldAnswerKey.json');

const [databaseFilePath, structureArgument = ''] = process.argv.slice(2);
const wantedName = structureArgument.replace('--structure=', '');
if (!databaseFilePath || !fs.existsSync(databaseFilePath)) {
	process.stderr.write('give the path of a copy of the database\n');
	process.exit(1);
}

const database = new Database(databaseFilePath, { readonly: true });
const getValidator = (name) => require(`../../frameworkLib/validators/${name}/${name}`);

// --------------------------------------------------
// THE REAL THINGS
// Each kind gives its things one at a time: a name, and a call to its validator.

const eachBlock = ({ blockType }) =>
	function* () {
		const statement = database.prepare('SELECT CAST(text AS BLOB) AS blockBuffer FROM blocks WHERE refId = ?');
		for (const block of goldBlockList.filter((oneBlock) => oneBlock.blockType === blockType)) {
			const { blockBuffer } = statement.get(block.schemaBlockRefId);
			yield { name: block.subject, validate: (callback) => validateBlock({ blockType, blockBuffer }, callback) };
		}
	};

const withoutNulls = (row) => Object.fromEntries(Object.entries(row).filter(([, columnValue]) => columnValue !== null));

function* eachManifest() {
	const memberStatement = database.prepare(
		`SELECT schemaBlockRefId, position, manifestBlocks.description, producedByRecipeName, kind AS blockType, subject, requires
		FROM manifestBlocks JOIN blocks ON blocks.refId = schemaBlockRefId WHERE manifestRefId = ? ORDER BY position`,
	);
	const manifestRowList = database
		.prepare(
			`SELECT refId AS manifestId, name, description, recipeName, recipeHash, recipeFileName,
				basedOnManifestRefId AS basedOnManifestId, createdAt FROM manifests`,
		)
		.all();
	for (const manifestRow of manifestRowList) {
		const memberList = memberStatement.all(manifestRow.manifestId).map(({ requires, ...member }) => ({
			...withoutNulls(member),
			...(requires !== null && { requiredSchemaBlockRefIdList: JSON.parse(requires) }),
		}));
		const manifest = { ...withoutNulls(manifestRow), memberList };
		yield { name: manifestRow.name, validate: (callback) => getValidator('manifest').validate({ manifest }, callback) };
	}
}

function* eachJudgeAnswer() {
	const answerForm = require('../../questionLib/answerForms/matching.json');
	const rows = database.prepare('SELECT promptHash, model, rendererVersion, judgmentJson FROM judgmentCacheEntries');
	for (const { judgmentJson, ...address } of rows.iterate()) {
		const request = { address, judgeAnswer: JSON.parse(judgmentJson), answerForm };
		yield { name: address.promptHash, validate: (callback) => getValidator('judgeAnswer').validate(request, callback) };
	}
}

function* eachEmbedding() {
	const rows = database.prepare(
		'SELECT embeddingModelVersion, embeddingDims, textHash, sourceText, vectorBase64 FROM vectorCacheEntries',
	);
	for (const embedding of rows.iterate()) {
		yield { name: embedding.textHash, validate: (callback) => getValidator('embedding').validate({ embedding }, callback) };
	}
}

// The other rows of this table hold a person's own decisions, as plain text tables.
function* eachSavedDecisions() {
	const rowList = database
		.prepare("SELECT decisionBlockHash, pairKey FROM decisionBlocks WHERE substr(frozenText, 1, 1) = '{'")
		.all();
	const statement = database
		.prepare('SELECT CAST(frozenText AS BLOB) FROM decisionBlocks WHERE decisionBlockHash = ?')
		.pluck();
	for (const { decisionBlockHash, pairKey } of rowList) {
		const decisionBuffer = statement.get(decisionBlockHash);
		const name = `${pairKey} ${decisionBlockHash.slice(0, 8)}`;
		yield { name, validate: (callback) => getValidator('savedDecisions').validate({ decisionBuffer }, callback) };
	}
}

const eachByStructure = {
	...Object.fromEntries(blockKindList.map(({ blockType, validatorName }) => [validatorName, eachBlock({ blockType })])),
	manifest: eachManifest,
	judgeAnswer: eachJudgeAnswer,
	embedding: eachEmbedding,
	savedDecisions: eachSavedDecisions,
};

// --------------------------------------------------
// RUN

const nameList = wantedName ? [wantedName] : Object.keys(eachByStructure);
if (!eachByStructure[nameList[0]]) {
	process.stderr.write(`there is no structure ${wantedName}. There are: ${Object.keys(eachByStructure).join(', ')}\n`);
	process.exit(1);
}

const tableNameByStructure = {
	manifest: 'manifests',
	judgeAnswer: 'judgmentCacheEntries',
	embedding: 'vectorCacheEntries',
	savedDecisions: 'decisionBlocks',
};
const findTable = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?");
const missingList = nameList
	.map((structureName) => tableNameByStructure[structureName] || 'blocks')
	.filter((tableName) => !findTable.get(tableName));
if (missingList.length > 0) {
	process.stderr.write(`${databaseFilePath} has no table ${[...new Set(missingList)].join(', ')}\n`);
	process.exit(1);
}

const mostShown = 10;
let wrongTotal = 0;

nameList.forEach((structureName) => {
	const startedAt = Date.now();
	let checkedCount = 0;
	let wrongCount = 0;
	for (const { name, validate } of eachByStructure[structureName]()) {
		checkedCount += 1;
		validate((err, { problemList = [] } = {}) => {
			if (!err && problemList.length === 0) {
				return;
			}
			wrongCount += 1;
			if (wrongCount <= mostShown) {
				process.stdout.write(`  ${name}: ${err || describeProblems({ problemList })}\n`);
			}
		});
	}
	wrongTotal += wrongCount;
	const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
	process.stdout.write(`${structureName}: ${checkedCount} checked, ${wrongCount} with a problem, ${seconds} s\n`);
});

database.close();
process.exitCode = wrongTotal === 0 ? 0 : 1;
