'use strict';

// The graph download of one standard: what promotion read back from the graph, and the verdict that judged it.
//
//     makeGraphZip({ settings, rules, standard, layerKeyList, graphFacts, promotionFolderPath }, callback)
//       ->  callback(err, { zipBuffer, readmeText, zipEntryList, verdict })
//
// It reads promotion's result folder and the standard's own SHA256SUMS and standardSourceLocation, never a publisher's
// file. The zip holds:
//
//     README_DOWNLOAD.md
//     graph/statementListing.jsonl                     statementListing: each line {statementKey, statement: {...}}
//     graph/<rebuilt files>                            rebuiltSource: promotion's rebuiltSource/, as it is
//     validation/thisGraph/roundTripVerdict.json       promotion's verdict, as it is
//     validation/thisGraph/layers/<layerKey>/roundTripVerdict.json
//     NOTICE.txt, <the agreement>                      when the rules give a notice
//
// Promotion writes a statement line as {statementKey, ...statement}; the old tool wrote {statementKey, statement}, and a
// colleague's program reads that shape, so each line is rewritten to it.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { findSnapshotFolder } = require('./findSnapshotFolder');
const { readSourceUrlRecord, notRecordedText } = require('./sourceUrlRecord');
const { graphReadmeText } = require('./readmeText');
const { makeLicenceNotice } = require('./licenceNotice');
const { verdictFileName, statementFileName } = require('./readPromotionFolder');
const { buildZipBuffer } = require('./writeZip');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const readmeFileName = 'README_DOWNLOAD.md';
const listingEntryPath = 'graph/statementListing.jsonl';
const verdictEntryFolder = 'validation/thisGraph';
const rebuiltFolderName = 'rebuiltSource';

// One line of promotion's in the old tool's shape. A line that isn't JSON, or has no key, refuses the listing.
const rewriteListing = (statementText) => {
	const faultList = [];
	const lineList = statementText
		.split('\n')
		.filter((line) => line !== '')
		.map((line, index) => {
			let parsed;
			try {
				parsed = JSON.parse(line);
			} catch (parseError) {
				faultList.push(`line ${index + 1} is not JSON`);
				return '';
			}
			const { statementKey, ...statement } = parsed;
			if (typeof statementKey !== 'string' || statementKey === '') {
				faultList.push(`line ${index + 1} has no statementKey`);
				return '';
			}
			return JSON.stringify({ statementKey, statement });
		});
	return { faultList, listingText: lineList.map((line) => `${line}\n`).join(''), lineCount: lineList.length };
};

const listFiles = (folderPath) =>
	fs
		.readdirSync(folderPath, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(folderPath, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
		.sort();

const makeGraphZip = ({ settings, rules, standard, layerKeyList, graphFacts, promotionFolderPath }, callback) => {
	const { standardKey, snapshotKey } = standard;
	const offeredRow = rules.offeredStandardList.find((row) => row.standardKey === standardKey);
	const notice = rules.licenceNoticeList.find((row) => row.standardKey === standardKey);
	const roundTripPathOf = (subjectKey, ...partList) => path.join(promotionFolderPath, 'roundTrip', subjectKey, ...partList);
	const { snapshotPath, snapshotFolderText } = findSnapshotFolder({ settings, pluginName: standardKey, snapshotKey });
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		next(snapshotPath ? '' : `${moduleName}: ${standardKey}: no folder ${snapshotFolderText}`, args);
	});

	// --------------------------------------------------
	// THE VERDICTS, AS PROMOTION WROTE THEM

	const readVerdict = ({ subjectKey, entryPath }, verdictCallback) => {
		fs.readFile(roundTripPathOf(subjectKey, verdictFileName), (readError, verdictBuffer) => {
			if (readError) {
				verdictCallback(`${moduleName}: ${subjectKey}: ${readError.message}`);
				return;
			}
			let verdict;
			try {
				verdict = JSON.parse(verdictBuffer.toString('utf8'));
			} catch (parseError) {
				verdictCallback(`${moduleName}: ${subjectKey}: its verdict is not JSON: ${parseError.message}`);
				return;
			}
			verdictCallback('', { verdict, verdictEntry: { entryPath, contentBuffer: verdictBuffer } });
		});
	};

	taskList.push((args, next) => {
		readVerdict({ subjectKey: standardKey, entryPath: `${verdictEntryFolder}/${verdictFileName}` }, (err, read) => next(err, { ...args, ...read }));
	});

	layerKeyList.forEach((layerKey) => {
		taskList.push((args, next) => {
			const entryPath = `${verdictEntryFolder}/layers/${layerKey}/${verdictFileName}`;
			readVerdict({ subjectKey: `${standardKey}:${layerKey}`, entryPath }, (err, read = {}) => {
				const layerVerdictList = [...args.layerVerdictList, { layerKey, verdict: read.verdict, verdictEntry: read.verdictEntry }];
				next(err, { ...args, layerVerdictList });
			});
		});
	});

	// --------------------------------------------------
	// WHAT THE GRAPH GAVE BACK

	const graphContentByKind = {
		statementListing: (args, next) => {
			fs.readFile(roundTripPathOf(standardKey, statementFileName), 'utf8', (readError, statementText) => {
				if (readError) {
					next(`${moduleName}: ${standardKey}: ${readError.message}`);
					return;
				}
				const { faultList, listingText, lineCount } = rewriteListing(statementText);
				const countFault = lineCount === args.verdict.graphStatementCount ? [] : [`it has ${lineCount} lines and the verdict counts ${args.verdict.graphStatementCount}`];
				const allFaultList = [...faultList, ...countFault];
				if (allFaultList.length) {
					next(`${moduleName}: ${standardKey}: ${statementFileName}: ${allFaultList.slice(0, 5).join('; ')}`);
					return;
				}
				next('', { ...args, graphEntryList: [{ entryPath: listingEntryPath, contentBuffer: Buffer.from(listingText, 'utf8') }], rebuiltFileNameList: [] });
			});
		},
		rebuiltSource: (args, next) => {
			const rebuiltPath = roundTripPathOf(standardKey, rebuiltFolderName);
			const rebuiltFileNameList = fs.existsSync(rebuiltPath) ? listFiles(rebuiltPath) : [];
			if (!rebuiltFileNameList.length) {
				next(`${moduleName}: ${standardKey}: the rules give it a graph of rebuilt files, and promotion rebuilt none (${rebuiltPath})`);
				return;
			}
			const graphEntryList = rebuiltFileNameList.map((fileName) => ({
				entryPath: `graph/${fileName}`,
				contentBuffer: fs.readFileSync(path.join(rebuiltPath, ...fileName.split('/'))),
			}));
			next('', { ...args, graphEntryList, rebuiltFileNameList });
		},
	};

	taskList.push((args, next) => graphContentByKind[offeredRow.graphFacetKind](args, next));

	// --------------------------------------------------
	// WHERE THE SOURCE CAME FROM, AND ITS NOTICE

	taskList.push((args, next) => {
		readSourceUrlRecord({ snapshotPath }, (err, { sourceUrlRecord } = {}) => next(err, { ...args, sourceUrlRecord }));
	});

	taskList.push((args, next) => {
		const sumsFilePath = path.join(snapshotPath, 'SHA256SUMS');
		fs.readFile(sumsFilePath, (readError, sumsBuffer) => {
			const sumsFileSha256 = readError ? '' : crypto.createHash('sha256').update(sumsBuffer).digest('hex');
			next(readError ? `${moduleName}: ${standardKey}: ${readError.message}` : '', { ...args, sumsFileSha256 });
		});
	});

	taskList.push((args, next) => {
		makeLicenceNotice({ notice, snapshotPath }, (err, licenceNotice) => next(err, { ...args, ...licenceNotice }));
	});

	// --------------------------------------------------
	// THE README AND THE ZIP

	taskList.push((args, next) => {
		const { verdict, layerVerdictList, rebuiltFileNameList, sourceUrlRecord, sumsFileSha256, noticeReadmeText } = args;
		const facts = {
			...standard,
			...{ groupName: offeredRow.groupName, descriptionText: offeredRow.descriptionText, graphFacetKind: offeredRow.graphFacetKind },
			...graphFacts,
			...{ snapshotFolderText, sumsFileSha256, sourceUrlRecord, notRecordedText },
			...{ verdict, layerVerdictList, rebuiltFileNameList, noticeReadmeText },
			comparisonLimitText: (verdict.comparison || {}).comparisonLimitText,
		};
		graphReadmeText(facts, (err, { readmeText } = {}) => next(err, { ...args, readmeText }));
	});

	taskList.push((args, next) => {
		const { readmeText, graphEntryList, verdictEntry, layerVerdictList, noticeEntryList } = args;
		const zipEntryList = [
			{ entryPath: readmeFileName, contentBuffer: Buffer.from(readmeText, 'utf8') },
			...graphEntryList,
			verdictEntry,
			...layerVerdictList.map((layerVerdict) => layerVerdict.verdictEntry),
			...noticeEntryList,
		];
		buildZipBuffer({ zipEntryList }, (err, { zipBuffer } = {}) => next(err, { ...args, zipBuffer, zipEntryList }));
	});

	pipeRunner(taskList.getList(), { layerVerdictList: [] }, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { zipBuffer, readmeText, zipEntryList, verdict } = args;
		callback('', { zipBuffer, readmeText, zipEntryList, verdict });
	});
};

module.exports = { makeGraphZip, rewriteListing };
