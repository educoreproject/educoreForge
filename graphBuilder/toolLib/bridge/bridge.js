'use strict';

// Makes the relationship blocks of one pair of standards: one for each way the source links to the
// target. It works in memory, from blocks in the store, and needs no graph.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { openPair } = require('./lib/openPair');
const findLinksByMatchBasis = require('./lib/linkMakers');
const { countRecords } = require('./lib/countRecords');
const { makeBlock } = require('./lib/makeBlock');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ stores, callPlugin, spendGuard }) => {
		// --------------------------------------------------
		// ONE PAIRING

		const runPairing = ({ pairing, pair, preferredBlockRefIdList, recipeName }, callback) => {
			const taskList = new taskListPlus();

			taskList.push((args, next) => {
				const findLinks = findLinksByMatchBasis[pairing.matchBasis];
				const request = { stores, callPlugin, spendGuard, pairing, pair, recipeName };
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
					callback(`${moduleName}: ${pairing.pairingName}: ${err}`);
					return;
				}
				const { found, linkCounts, made, alreadySaved } = args;
				callback('', {
					pairingName: pairing.pairingName,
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

		const run = (request, callback) => {
			const { sourceKey, targetKey, baseBlockRefIdByStandardKey } = request;
			const { preferredBlockRefIdList, recipeName } = request;

			openPair(
				{ stores, callPlugin, sourceKey, targetKey, baseBlockRefIdByStandardKey },
				(openErr, opened) => {
					if (openErr) {
						callback(`${moduleName}: ${sourceKey} to ${targetKey}: ${openErr}`);
						return;
					}
					const { pair, pairingList } = opened;
					const taskList = new taskListPlus();
					pairingList.forEach((pairing) => {
						taskList.push((args, next) => {
							const pairingRequest = { pairing, pair, preferredBlockRefIdList, recipeName };
							runPairing(pairingRequest, (err, pairingReport) =>
								next(err, { pairingReportList: [...args.pairingReportList, pairingReport] }),
							);
						});
					});
					pipeRunner(taskList.getList(), { pairingReportList: [] }, (err, args) => {
						if (err) {
							callback(err);
							return;
						}
						callback('', { pairingReportList: args.pairingReportList });
					});
				},
			);
		};

		return { run };
	};

module.exports = moduleFunction({ moduleName });
