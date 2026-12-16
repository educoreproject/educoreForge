'use strict';

// The downloads of one promoted graph: two zips a standard, and downloads.json, in one new folder.
//
//     makeDownloads({ settings, rulesFilePath, graphName }, callback)
//       ->  callback(err, { downloadFolderPath, rulesFileSha256, offeredFileCount, withheldList, notInGraphList })
//
// It opens no graph and no store: promotion's result folder says what the graph holds. Every standard in the graph must
// have a row in the rules, or nothing is made, so a standard nobody has ruled on is never offered by accident. The files
// are written in a folder beside the final one and it is renamed once they all are; a folder already there is refused,
// never written over. The date is the day promotion finished, so the same promotion always gives the same bytes.

const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { readRules } = require('./readRules');
const { readPromotionFolder, verdictFileName } = require('./readPromotionFolder');
const { findSnapshotFolder } = require('./findSnapshotFolder');
const { readSourceUrlRecord } = require('./sourceUrlRecord');
const { makeSourceZip } = require('./makeSourceZip');
const { makeGraphZip } = require('./makeGraphZip');
const { downloadEntryOf, downloadsManifestOf } = require('./downloadEntry');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const manifestFileName = 'downloads.json';
const datePattern = /^\d{4}-\d{2}-\d{2}T/;

// --------------------------------------------------
// WHAT EACH STANDARD GETS

// Every standard of the graph, with its rules, its layers and its round trip; or the faults that stop the run.
const planStandards = ({ rules, promotionCheck }) => {
	const { standardList, roundTripList } = promotionCheck;
	const faultList = [];
	const standardPlanList = [...standardList]
		.sort((a, b) => Buffer.compare(Buffer.from(a.standardKey), Buffer.from(b.standardKey)))
		.map((standard) => {
			const { standardKey } = standard;
			const offeredRow = rules.offeredStandardList.find((row) => row.standardKey === standardKey);
			if (!offeredRow) {
				faultList.push(`${standardKey} is in the graph and has no row in the rules`);
				return null;
			}
			const layerRowList = roundTripList.filter(({ subjectKey, isLayer }) => isLayer && subjectKey.startsWith(`${standardKey}:`));
			const graphLayerKeyList = layerRowList.map(({ subjectKey }) => subjectKey.slice(standardKey.length + 1)).sort();
			if (JSON.stringify(graphLayerKeyList) !== JSON.stringify([...offeredRow.layerKeyList].sort())) {
				faultList.push(`${standardKey}: the rules name the layers [${offeredRow.layerKeyList}] and the graph has [${graphLayerKeyList}]`);
				return null;
			}
			const hold = rules.licenceHoldList.find((row) => row.standardKey === standardKey);
			return {
				...{ standard, offeredRow, hold: hold || null },
				roundTripRow: roundTripList.find(({ subjectKey }) => subjectKey === standardKey),
				layerList: offeredRow.layerKeyList.map((layerKey) => ({
					layerKey,
					snapshotKey: layerRowList.find(({ subjectKey }) => subjectKey === `${standardKey}:${layerKey}`).snapshotKey,
				})),
			};
		});
	return { faultList, standardPlanList: standardPlanList.filter(Boolean) };
};

const heldFacet = ({ hold, facetName }) => (hold && hold.facetList.includes(facetName) ? hold : null);

// --------------------------------------------------
// ONE STANDARD'S TWO ENTRIES

const makeStandardDownloads = ({ settings, rules, graphFacts, promotionFolderPath, standardPlan }, callback) => {
	const { standard, offeredRow, hold, roundTripRow, layerList } = standardPlan;
	const { standardKey, sourceName, snapshotKey } = standard;
	const readmeStandard = { ...standard, standardName: sourceName };
	const sourceHold = heldFacet({ hold, facetName: 'source' });
	const graphHold = heldFacet({ hold, facetName: 'graph' });
	const { snapshotPath, snapshotFolderText } = findSnapshotFolder({ settings, pluginName: standardKey, snapshotKey });
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		if (!snapshotPath) {
			next(`${moduleName}: ${standardKey}: no folder ${snapshotFolderText}`);
			return;
		}
		readSourceUrlRecord({ snapshotPath }, (err, { sourceUrlRecord } = {}) => next(err, { ...args, sourceUrlRecord }));
	});

	taskList.push((args, next) => {
		const verdictPath = path.join(promotionFolderPath, 'roundTrip', standardKey, verdictFileName);
		fs.readFile(verdictPath, 'utf8', (readError, verdictText) => {
			if (readError) {
				next(`${moduleName}: ${standardKey}: ${readError.message}`);
				return;
			}
			let verdict;
			try {
				verdict = JSON.parse(verdictText);
			} catch (parseError) {
				next(`${moduleName}: ${verdictPath} is not JSON: ${parseError.message}`);
				return;
			}
			next('', { ...args, comparisonLimitText: (verdict.comparison || {}).comparisonLimitText });
		});
	});

	taskList.push((args, next) => {
		if (sourceHold) {
			next('', args);
			return;
		}
		const request = {
			...{ settings, rules, standard: readmeStandard, layerList, graphFacts },
			...{ comparisonLimitText: args.comparisonLimitText, graphUnavailableReason: graphHold ? graphHold.unavailableReason : '' },
		};
		makeSourceZip(request, (err, madeZip) => next(err, { ...args, sourceZip: madeZip }));
	});

	taskList.push((args, next) => {
		if (graphHold) {
			next('', args);
			return;
		}
		const request = { settings, rules, standard: readmeStandard, layerKeyList: offeredRow.layerKeyList, graphFacts, promotionFolderPath };
		makeGraphZip(request, (err, madeZip) => next(err, { ...args, graphZip: madeZip }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const shared = { standard, offeredRow, roundTripRow, sourceUrlRecord: args.sourceUrlRecord };
		const facetList = [
			{ facetName: 'source', hold: sourceHold, madeZip: args.sourceZip },
			{ facetName: 'graph', hold: graphHold, madeZip: args.graphZip },
		];
		callback('', {
			entryList: facetList.map((facet) => downloadEntryOf({ ...shared, ...facet })),
			fileList: facetList
				.filter(({ madeZip }) => madeZip)
				.map(({ facetName, madeZip }) => ({ fileName: `${standardKey}-${facetName}.zip`, contentBuffer: madeZip.zipBuffer })),
		});
	});
};

// --------------------------------------------------
// THE RUN

const makeDownloads = ({ settings, rulesFilePath, graphName }, callback) => {
	const { xLog } = process.global;
	const { downloadFolder } = settings.downloads;
	const finalPath = path.join(downloadFolder, graphName);
	const writingPath = path.join(downloadFolder, `.writing-${graphName}-${process.pid}`);
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const faultText = !fs.existsSync(downloadFolder)
			? `the download folder ${downloadFolder} does not exist`
			: fs.existsSync(finalPath)
				? `${finalPath} is there already; move it away first`
				: fs.existsSync(writingPath)
					? `${writingPath} is left from a run that stopped; move it away first`
					: '';
		next(faultText ? `${moduleName}: ${faultText}` : '', args);
	});

	taskList.push((args, next) => {
		readRules({ rulesFilePath }, (err, { rules, rulesFileSha256 } = {}) => {
			if (!err) {
				xLog.status(`${moduleName}: rules ${rulesFilePath}, sha256 ${rulesFileSha256}`);
			}
			next(err, { ...args, rules, rulesFileSha256 });
		});
	});

	taskList.push((args, next) => {
		const { promotionResultFolder } = settings.promotion;
		readPromotionFolder({ promotionResultFolder, graphName }, (err, read) => next(err, { ...args, ...read }));
	});

	taskList.push((args, next) => {
		const { promotionCheck } = args;
		if (!datePattern.test(promotionCheck.finishedAt || '')) {
			next(`${moduleName}: ${graphName}: its check file has no finishedAt to date the downloads by`);
			return;
		}
		const { faultList, standardPlanList } = planStandards({ rules: args.rules, promotionCheck });
		if (faultList.length) {
			next(`${moduleName}: ${graphName}: nothing was made, because ${faultList.join('; ')}`);
			return;
		}
		const graphFacts = { graphName, graphContractSha256: promotionCheck.graphContractSha256, generatedDate: promotionCheck.finishedAt.slice(0, 10) };
		next('', { ...args, standardPlanList, graphFacts, entryList: [], fileList: [] });
	});

	taskList.push((args, next) => {
		const { rules, graphFacts, folderPath, standardPlanList } = args;
		const standardTaskList = new taskListPlus();
		standardPlanList.forEach((standardPlan) => {
			standardTaskList.push((made, standardNext) => {
				makeStandardDownloads({ settings, rules, graphFacts, promotionFolderPath: folderPath, standardPlan }, (err, { entryList, fileList } = {}) =>
					standardNext(err, { entryList: [...made.entryList, ...(entryList || [])], fileList: [...made.fileList, ...(fileList || [])] })
				);
			});
		});
		pipeRunner(standardTaskList.getList(), { entryList: [], fileList: [] }, (err, made = {}) => next(err, { ...args, ...made }));
	});

	// --------------------------------------------------
	// THE FOLDER

	taskList.push((args, next) => {
		const { graphFacts, entryList, fileList } = args;
		const manifest = downloadsManifestOf({ ...graphFacts, entryList });
		const allFileList = [...fileList, { fileName: manifestFileName, contentBuffer: Buffer.from(`${JSON.stringify(manifest, null, '\t')}\n`, 'utf8') }];
		fs.mkdir(writingPath, (mkdirError) => {
			if (mkdirError) {
				next(`${moduleName}: ${mkdirError.message}`);
				return;
			}
			const writeTaskList = new taskListPlus();
			allFileList.forEach(({ fileName, contentBuffer }) => {
				writeTaskList.push((writeArgs, writeNext) => {
					fs.writeFile(path.join(writingPath, fileName), contentBuffer, (err) => writeNext(err ? `${moduleName}: ${err.message}` : '', writeArgs));
				});
			});
			pipeRunner(writeTaskList.getList(), {}, (err) => next(err, { ...args, manifest }));
		});
	});

	taskList.push((args, next) => {
		fs.rename(writingPath, finalPath, (err) => next(err ? `${moduleName}: ${err.message}` : '', args));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { rulesFileSha256, manifest, fileList, rules } = args;
		const graphStandardKeyList = manifest.entryList.map(({ standardKey }) => standardKey);
		callback('', {
			...{ downloadFolderPath: finalPath, rulesFileSha256, offeredFileCount: fileList.length },
			withheldList: manifest.entryList.filter(({ available }) => !available).map(({ downloadId }) => downloadId),
			notInGraphList: rules.offeredStandardList.map(({ standardKey }) => standardKey).filter((standardKey) => !graphStandardKeyList.includes(standardKey)),
		});
	});
};

module.exports = { makeDownloads, manifestFileName };
