'use strict';

// Makes the relationship blocks of one pair of standards: one for each way the source links to the
// target. It works in memory, from blocks in the store, and needs no graph.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { nameForPeople } = require('../../frameworkLib/choosePairings');
const { runAtMost } = require('../../frameworkLib/runAtMost');
const { openPair } = require('./lib/openPair');
const findLinksByMatchBasis = require('./lib/linkMakers');
const { countRecords } = require('./lib/countRecords');
const { makeBlock } = require('./lib/makeBlock');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ stores, callPlugin, spendGuard, settings }) => {
		// --------------------------------------------------
		// ONE PAIRING

		const runPairing = ({ pairing, pair, preferredBlockRefIdList, recipeName }, callback) => {
			const taskList = new taskListPlus();

			taskList.push((args, next) => {
				const findLinks = findLinksByMatchBasis[pairing.matchBasis];
				const request = { stores, callPlugin, spendGuard, settings, pairing, pair, recipeName };
				findLinks(request, (err, found) => next(err, { ...args, found }));
			});

			taskList.push((args, next) => {
				const { found } = args;
				const linkCounts = found.linkCounts || countRecords(found);
				if (linkCounts.pickedCount === 0) {
					next('', { ...args, linkCounts, made: { block: null, keptOlderBlock: false } });
					return;
				}
				const request = { stores, pairing, pair, preferredBlockRefIdList, ...found };
				makeBlock(request, (err, made) => next(err, { ...args, linkCounts, made }));
			});

			taskList.push((args, next) => {
				const { block, decisions, keptOlderBlock } = args.made;
				if (!block || keptOlderBlock) {
					next('', { ...args, alreadySaved: keptOlderBlock });
					return;
				}
				const producedBy = `graphBuilder '${recipeName}'`;
				stores.saveBridgeResult({ block, decisions, producedBy }, (err, saved) =>
					next(err, { ...args, ...saved }),
				);
			});

			pipeRunner(taskList.getList(), {}, (err, args) => {
				if (err) {
					callback(`${moduleName}: ${nameForPeople(pairing)}: ${err}`);
					return;
				}
				const { found, linkCounts, made, alreadySaved } = args;
				callback('', {
					pairingName: nameForPeople(pairing),
					schemaBlockRefId: made.block ? made.block.schemaBlockRefId : null,
					alreadySaved,
					keptOlderBlock: made.keptOlderBlock,
					...linkCounts,
					edgeCount: made.block ? made.block.edgeList.length : 0,
					...found.answerCounts,
				});
			});
		};

		// --------------------------------------------------
		// EVERY PAIRING OF THE TWO STANDARDS, ONE AFTER ANOTHER
		// A request may name another judge or wording than the pairings do, with a discriminator.

		const run = (request, callback) => {
			const { sourceKey, targetKey, baseBlockRefIdByStandardKey } = request;
			const { preferredBlockRefIdList, recipeName, judgeName, questionFormName, discriminator } = request;

			openPair(
				{
					stores,
					callPlugin,
					sourceKey,
					targetKey,
					baseBlockRefIdByStandardKey,
					otherJudge: { judgeName, questionFormName, discriminator },
				},
				(openErr, opened) => {
					if (openErr) {
						callback(`${moduleName}: ${sourceKey} to ${targetKey}: ${openErr}`);
						return;
					}
					const { pair, pairingList } = opened;
					const worker = (pairing, whenMade) =>
						runPairing({ pairing, pair, preferredBlockRefIdList, recipeName }, whenMade);
					runAtMost({ limit: 1, itemList: pairingList, worker }, (err, pairingReportList) =>
						callback(err, err ? undefined : { pairingReportList }),
					);
				},
			);
		};

		return { run };
	};

module.exports = moduleFunction({ moduleName });
