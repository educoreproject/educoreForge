'use strict';

// Runs the bridge tool for one pair of standards and compares each block with the gold's.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeBridge = require('../../../toolLib/bridge/bridge');
const { openPluginCaller } = require('../../../frameworkLib/pluginCaller/pluginCaller');
const { openStores } = require('../../../frameworkLib/stores/stores');
const { readWholeBlock } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const { blockList: goldBlockList } = require('../../gold/goldAnswerKey.json');
const { findGoldBase, findGoldRelationshipList } = require('./goldPair');

// A guard with nothing to spend.
const emptyPurse = {
	reserve: () => false,
	settle: () => {},
	getTotals: () => ({ spendLimit: 0, spentDollars: 0, heldDollars: 0 }),
};

const prepareToBridge = ({ databaseFilePath }, callback) => {
	const taskList = new taskListPlus();
	taskList.push((args, next) => {
		openPluginCaller({ extraPluginFolderList: [] }, (err, pluginCaller) => next(err, { ...args, ...pluginCaller }));
	});
	taskList.push((args, next) => {
		const publishedAddressFilePath = '';
		openStores({ databaseFilePath, publishedAddressFilePath }, (err, stores) => next(err, { ...args, stores }));
	});
	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { stores, callPlugin, listPlugins } = args;
		const bridge = makeBridge({ stores, callPlugin, spendGuard: emptyPurse });
		callback('', { stores, bridge, callPlugin, listPlugins });
	});
};

// --------------------------------------------------
// THE LINKS OF TWO BLOCKS

const describeLinks = ({ block }) =>
	new Set(
		block.edgeList.map(({ fromStableId, edgeType, toStableId }) => `${fromStableId} ${edgeType} ${toStableId}`),
	);

const compareLinks = ({ stores, schemaBlockRefId, goldBlockRefId }, callback) => {
	const taskList = new taskListPlus();
	[schemaBlockRefId, goldBlockRefId].forEach((refId) =>
		taskList.push((linksList, next) => {
			stores.getBlock({ schemaBlockRefId: refId }, (err, blockRow) =>
				next(err, err ? linksList : [...linksList, describeLinks({ block: readWholeBlock({ blockRow }) })]),
			);
		}),
	);
	pipeRunner(taskList.getList(), [], (err, linksList) => {
		if (err) {
			callback(err);
			return;
		}
		const [links, goldLinks] = linksList;
		const extraList = [...links].filter((link) => !goldLinks.has(link));
		const lackingList = [...goldLinks].filter((link) => !links.has(link));
		callback('', { extraList, lackingList });
	});
};

// --------------------------------------------------
// ONE PAIRING'S REPORT

// A gold subject ends with what kind of links the block holds, and the discriminator if it has one.
const endingByMatchBasis = {
	derived: 'close',
	declared: 'exact',
	declaredNodeIdentity: 'exact',
	structural: 'struct',
};
const nameGoldEnding = ({ matchBasis, discriminator }) =>
	`_${endingByMatchBasis[matchBasis]}${discriminator && `~${discriminator}`}`;

const describeReport = (report) =>
	[
		`${report.pairingName}: ${report.edgeCount} links`,
		`${report.savedAnswerCount} answers found, ${report.askedCount} asked`,
		report.schemaBlockRefId ? report.schemaBlockRefId.slice(0, 12) : 'no block',
	].join(', ');

const compareReport = ({ stores, report, goldEntry, say }, callback) => {
	const { schemaBlockRefId } = report;
	if (!goldEntry) {
		say(`${describeReport(report)}. The gold has no such bridge`);
		callback('', schemaBlockRefId === null);
		return;
	}
	if (schemaBlockRefId === goldEntry.schemaBlockRefId) {
		say(`${describeReport(report)}. The gold's block`);
		callback('', true);
		return;
	}
	if (schemaBlockRefId === null) {
		say(`${describeReport(report)}. The gold has ${goldEntry.schemaBlockRefId.slice(0, 12)}`);
		callback('', false);
		return;
	}
	compareLinks({ stores, schemaBlockRefId, goldBlockRefId: goldEntry.schemaBlockRefId }, (err, result) => {
		if (err) {
			callback(err);
			return;
		}
		const { extraList, lackingList } = result;
		say(`${describeReport(report)}. NOT THE GOLD'S ${goldEntry.schemaBlockRefId.slice(0, 12)}`);
		say(`  ${extraList.length} links more than the gold, ${lackingList.length} less`);
		extraList.slice(0, 2).forEach((link) => say(`  more: ${link}`));
		lackingList.slice(0, 2).forEach((link) => say(`  less: ${link}`));
		callback('', false);
	});
};

// --------------------------------------------------
// ONE PAIR OF STANDARDS

const bridgeAndCompare = ({ stores, bridge, callPlugin, sourceKey, targetKey, say }, callback) => {
	const goldRelationshipList = findGoldRelationshipList({ sourceKey, targetKey });
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const listRequest = { pluginKind: 'bridge', pluginName: sourceKey, methodName: 'listPairings' };
		callPlugin(listRequest, (err, result) => next(err, { ...args, ...result }));
	});

	taskList.push((args, next) => {
		const request = {
			sourceKey,
			targetKey,
			baseBlockRefIdByStandardKey: {
				[sourceKey]: findGoldBase({ standardKey: sourceKey }).schemaBlockRefId,
				[targetKey]: findGoldBase({ standardKey: targetKey }).schemaBlockRefId,
			},
			preferredBlockRefIdList: goldBlockList.map(({ schemaBlockRefId }) => schemaBlockRefId),
			recipeName: 'bench test',
		};
		bridge.run(request, (err, result) => next(err, { ...args, ...result }));
	});

	taskList.push((args, next) => {
		const { pairingList, pairingReportList } = args;
		const compareList = new taskListPlus();
		pairingReportList.forEach((report) => {
			const pairing = pairingList.find(({ pairingName }) => pairingName === report.pairingName);
			const goldEntry = goldRelationshipList.find(({ subject }) => subject.endsWith(nameGoldEnding(pairing)));
			compareList.push((isRightList, nextReport) => {
				compareReport({ stores, report, goldEntry, say }, (err, isRight) =>
					nextReport(err, [...isRightList, isRight]),
				);
			});
		});
		pipeRunner(compareList.getList(), [], (err, isRightList) => next(err, { ...args, isRightList }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { isRightList } = args;
		const missingCount = goldRelationshipList.length - isRightList.length;
		if (missingCount > 0) {
			say(`${missingCount} of the gold's bridges between these two were not made`);
		}
		callback('', missingCount <= 0 && isRightList.every(Boolean));
	});
};

module.exports = { prepareToBridge, bridgeAndCompare };
