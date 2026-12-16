'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { askChecks } = require('./askChecks');
const { findKind, findRequestFault } = require('./graphKinds');
const { readOldGold } = require('./readOldGold');
const { readGraphFacts } = require('./readGraphFacts');
const { openResultFolder } = require('./resultFolder');
const { writePromotion } = require('./writePromotion');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const notPassed = 'skipRestOfPipe';

// Asks a graph everything its new name promises, and gives it the name if every answer is right. A graph that fails isn't
// touched.
const promoteGraph =
	({ callPlugin, standardKeyList, graphAccess, settings, validateGraph }) =>
	({ graphName, newGraphName, replacesGraphName, leftOutList = [] }, callback) => {
		const { xLog } = process.global;
		const taskList = new taskListPlus();

		// These outlive a step that fails.
		let graphHandle;
		let giveNameBack;

		// --------------------------------------------------
		// THE REQUEST

		taskList.push((args, next) => {
			const fault = findRequestFault({ graphName, newGraphName, replacesGraphName, leftOutList });
			next(fault, { ...args, newKind: findKind({ graphName: newGraphName }) });
		});

		taskList.push((args, next) => {
			graphAccess.listGraphs({}, (err, result) => {
				const isTaken = !err && result.graphList.some((graph) => graph.graphName === newGraphName);
				next(err || (isTaken ? `there is a graph ${newGraphName} already` : ''), args);
			});
		});

		taskList.push((args, next) => {
			if (!args.newKind.checkNameList.includes('nothingMissing')) {
				next('', args);
				return;
			}
			readOldGold({ settings, replacesGraphName }, (err, result) => next(err, { ...args, ...result }));
		});

		// No graph has the new name, so a folder that has it is a leftover: a promotion was stopped halfway, or the graph is gone.
		taskList.push((args, next) => {
			const mayMoveLeftover = args.newKind.mayBeTornDown;
			openResultFolder({ settings, newGraphName, mayMoveLeftover }, (err, resultFolder) => next(err, { ...args, resultFolder }));
		});

		// --------------------------------------------------
		// THE QUESTIONS

		taskList.push((args, next) => {
			graphAccess.openGraph({ graphName }, (err, opened) => {
				graphHandle = opened;
				next(err, args);
			});
		});

		taskList.push((args, next) => {
			readGraphFacts({ graphHandle }, (err, graphFacts) => next(err, { ...args, graphFacts }));
		});

		taskList.push((args, next) => {
			const { graphFacts, newKind, oldGold, resultFolder } = args;
			const { checkNameList } = newKind;
			const { writeRoundTrip } = resultFolder;
			const question = { checkNameList, graphHandle, graphFacts, oldGold, leftOutList, writeRoundTrip };
			askChecks({ graphAccess, callPlugin, standardKeyList, settings, validateGraph })(question, (err, answer) => next(err, { ...args, ...answer }));
		});

		// --------------------------------------------------
		// THE RESULT, BEFORE THE GRAPH IS TOUCHED

		taskList.push((args, next) => {
			const { graphFacts, checkList, changedMemberList, noteList, roundTripList, resultFolder } = args;
			const { passport, standardRootList, hubNameList, memberList } = graphFacts;
			const { manifestRefId, recipeName, recipeHash, judgeIdentityList } = passport;
			const passed = checkList.every((check) => check.passed);
			const promotionCheck = {
				...{ graphName, newGraphName, replacesGraphName, leftOutList, passed, checkList, noteList },
				...{ manifestId: manifestRefId, recipeName, recipeHash, judgeIdentityList },
				graphContractSha256: passport.graphContractSha256,
				standardNameList: [...new Set(standardRootList.map(({ sourceName }) => sourceName))].sort(),
				standardList: standardRootList.map(({ standardKey, sourceName, standardName, standardFamily, version, snapshotKey }) => ({
					...{ standardKey, sourceName, standardName, standardFamily, version, snapshotKey },
				})),
				hubNameList,
				memberList: memberList.map(({ subject, schemaBlockRefId }) => ({ subject, schemaBlockRefId })),
				...{ changedMemberList, roundTripList, finishedAt: new Date().toISOString() },
			};
			resultFolder.finish({ promotionCheck }, (err, finished) => {
				if (!err && passed) {
					giveNameBack = resultFolder.giveNameBack;
				}
				next(err || (passed ? '' : notPassed), { ...args, ...finished, passed, manifestId: manifestRefId });
			});
		});

		// --------------------------------------------------
		// THE NAME

		taskList.push((args, next) => {
			const { graphFacts, newKind, roundTripList, checkFilePath, checkFileSha256 } = args;
			const { writesCertificate } = newKind;
			const request = {
				...{ graphHandle, graphFacts, newGraphName, writesCertificate },
				...{ roundTripList, checkFilePath, checkFileSha256 },
			};
			writePromotion({ graphAccess })(request, (err) => next(err, args));
		});

		taskList.push((args, next) => {
			validateGraph({ graphHandle }, (err, result) => {
				const problemText = err ? '' : result.problemList.map(({ message, count }) => `${message}: ${count}`).join('; ');
				next(err || (problemText && `after writing on it, the graph is wrong: ${problemText}`), args);
			});
		});

		taskList.push((args, next) => {
			graphAccess.renameGraph({ graphName, newGraphName }, (err) => next(err, args));
		});

		// --------------------------------------------------
		// LEAVE IT AS IT WAS FOUND

		const leaveGraph = ({ nameNow }, leaveCallback) => {
			if (!graphHandle) {
				leaveCallback('');
				return;
			}
			graphHandle.close((closeErr) => {
				if (closeErr || !graphHandle.wasStopped) {
					leaveCallback(closeErr);
					return;
				}
				graphAccess.stopGraph({ graphName: nameNow }, leaveCallback);
			});
		};

		const joinErrors = (...errList) => errList.filter(Boolean).join('. And then: ');

		const endWithError = (err) => {
			const brokenText = giveNameBack
				? `. ${graphName} keeps its name, but it has been written on: tear it down and replay its manifest`
				: '';
			const giveBack = giveNameBack || ((giveCallback) => giveCallback(''));
			giveBack((giveErr) => {
				leaveGraph({ nameNow: graphName }, (leaveErr) => {
					callback(`${moduleName}: ${joinErrors(`${err}${brokenText}`, giveErr, leaveErr)}`);
				});
			});
		};

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err && err !== notPassed) {
				endWithError(err);
				return;
			}
			const { passed, checkList, changedMemberList, manifestId, resultFolderPath } = args;
			const nameNow = passed ? newGraphName : graphName;
			leaveGraph({ nameNow }, (leaveErr) => {
				if (leaveErr) {
					xLog.error(`${moduleName}: ${nameNow} couldn't be left as it was found: ${leaveErr}`);
				}
				callback('', { passed, graphName: nameNow, checkList, changedMemberList, manifestId, resultFolderPath });
			});
		});
	};

module.exports = { promoteGraph };
