'use strict';

// The source download of one standard: its snapshot, the snapshots of its layers, its licence notice, and a README.
//
//     makeSourceZip({ settings, rules, standard, layerList, graphFacts, comparisonLimitText, graphUnavailableReason }, callback)
//       ->  callback(err, { zipBuffer, readmeText })
//
// standard is { standardKey, standardName, standardFamily, version, snapshotKey }; layerList is [{ layerKey, snapshotKey }];
// graphFacts is { graphName, graphContractSha256, generatedDate }. The zip holds:
//
//     README_DOWNLOAD.md
//     source/<the snapshot's files>                    checked against SHA256SUMS, with the companions beside them
//     source/layers/<layerKey>/<the layer's files>     the same, for each layer
//     NOTICE.txt, <the agreement>                      when the rules give a notice; the agreement checked by its sha256

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { collectSnapshot } = require('./collectSnapshot');
const { findSnapshotFolder } = require('./findSnapshotFolder');
const { readSourceUrlRecord, notRecordedText } = require('./sourceUrlRecord');
const { sourceReadmeText, noticeTexts } = require('./readmeText');
const { buildZipBuffer } = require('./writeZip');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const readmeFileName = 'README_DOWNLOAD.md';
const noticeFileName = 'NOTICE.txt';

const sha256Of = (contentBuffer) => crypto.createHash('sha256').update(contentBuffer).digest('hex');

const makeSourceZip = ({ settings, rules, standard, layerList, graphFacts, comparisonLimitText, graphUnavailableReason }, callback) => {
	const { standardKey, snapshotKey } = standard;
	const offeredRow = rules.offeredStandardList.find((row) => row.standardKey === standardKey);
	const notice = rules.licenceNoticeList.find((row) => row.standardKey === standardKey);
	const taskList = new taskListPlus();

	// --------------------------------------------------
	// THE SNAPSHOTS

	const placeList = [
		{ pluginName: standardKey, snapshotKey, zipPathPrefix: 'source', layerKey: '' },
		...layerList.map(({ layerKey, snapshotKey: layerSnapshotKey }) => ({
			...{ pluginName: `${standardKey}/layers/${layerKey}`, snapshotKey: layerSnapshotKey },
			...{ zipPathPrefix: `source/layers/${layerKey}`, layerKey },
		})),
	].map((place) => ({ ...place, ...findSnapshotFolder({ settings, ...place }) }));

	taskList.push((args, next) => {
		const missingList = placeList.filter(({ snapshotPath }) => !snapshotPath).map(({ snapshotFolderText }) => snapshotFolderText);
		next(missingList.length ? `${moduleName}: ${standardKey}: no folder ${missingList.join(', ')}` : '', args);
	});

	placeList.forEach((place) => {
		taskList.push((args, next) => {
			collectSnapshot({ snapshotPath: place.snapshotPath, zipPathPrefix: place.zipPathPrefix, rules }, (err, snapshotReport) => {
				next(err, { ...args, snapshotReportList: [...args.snapshotReportList, { ...place, ...snapshotReport }] });
			});
		});
	});

	taskList.push((args, next) => {
		readSourceUrlRecord({ snapshotPath: placeList[0].snapshotPath }, (err, { sourceUrlRecord } = {}) => next(err, { ...args, sourceUrlRecord }));
	});

	// --------------------------------------------------
	// THE LICENCE NOTICE

	taskList.push((args, next) => {
		if (!notice) {
			next('', { ...args, noticeEntryList: [], noticeReadmeText: '' });
			return;
		}
		const { agreementRelativePath, agreementSha256 } = notice;
		const writeNotice = (agreementEntryList) =>
			noticeTexts({ notice, agreementEntryPath: agreementRelativePath }, (err, { noticeFileText, noticeReadmeText } = {}) => {
				const noticeEntryList = [{ entryPath: noticeFileName, contentBuffer: Buffer.from(noticeFileText || '', 'utf8') }, ...agreementEntryList];
				next(err, { ...args, noticeEntryList, noticeReadmeText });
			});
		if (!agreementRelativePath) {
			writeNotice([]);
			return;
		}
		fs.readFile(path.join(placeList[0].snapshotPath, agreementRelativePath), (readError, agreementBuffer) => {
			if (readError || sha256Of(agreementBuffer) !== agreementSha256) {
				next(`${moduleName}: ${standardKey}: the agreement ${agreementRelativePath} ${readError ? `can't be read: ${readError.message}` : 'is not the file the rules name by its sha256'}`);
				return;
			}
			writeNotice([{ entryPath: agreementRelativePath, contentBuffer: agreementBuffer }]);
		});
	});

	// --------------------------------------------------
	// THE README AND THE ZIP

	taskList.push((args, next) => {
		const { snapshotReportList, sourceUrlRecord, noticeReadmeText } = args;
		const facts = {
			...standard,
			...{ groupName: offeredRow.groupName, descriptionText: offeredRow.descriptionText },
			...graphFacts,
			...{ snapshotFolderText: placeList[0].snapshotFolderText, sumsFileSha256: snapshotReportList[0].sumsFileSha256 },
			...{ sourceUrlRecord, notRecordedText, snapshotReportList },
			...{ graphUnavailableReason, comparisonLimitText, noticeReadmeText },
		};
		sourceReadmeText(facts, (err, { readmeText } = {}) => next(err, { ...args, readmeText }));
	});

	taskList.push((args, next) => {
		const { readmeText, snapshotReportList, noticeEntryList } = args;
		const zipEntryList = [
			{ entryPath: readmeFileName, contentBuffer: Buffer.from(readmeText, 'utf8') },
			...snapshotReportList.flatMap(({ zipEntryList: snapshotEntryList }) => snapshotEntryList),
			...noticeEntryList,
		];
		buildZipBuffer({ zipEntryList }, (err, { zipBuffer } = {}) => next(err, { ...args, zipBuffer, zipEntryList }));
	});

	pipeRunner(taskList.getList(), { snapshotReportList: [] }, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { zipBuffer, readmeText, zipEntryList } = args;
		callback('', { zipBuffer, readmeText, zipEntryList });
	});
};

module.exports = { makeSourceZip };
