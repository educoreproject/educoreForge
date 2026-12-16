'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeOpenStandard = require('./lib/openStandard');
const checkSnapshot = require('../../frameworkLib/checkSnapshot');
const makeReadStandard = require('./lib/readStandard');
const { settleVersion } = require('./lib/settleVersion');
const makeBuildNodes = require('./lib/buildNodes');
const { addEmbedTextNodes } = require('./lib/addEmbedTextNodes');
const { numberSequences } = require('./lib/numberSequences');
const { settleParents } = require('./lib/settleParents');
const makeDescribeHub = require('./lib/describeHub');
const { makeHubCards } = require('./lib/hubCards/hubCards');
const { pointToVectors } = require('./lib/pointToVectors');
const makeFindVectors = require('./lib/findVectors');
const { makeVoyageEmbedder } = require('./lib/voyageEmbedder');
const { writeBaseBlock } = require('./lib/writeBaseBlock');
const makeMakeLayers = require('./lib/makeLayers');
const { checkBlocks } = require('./lib/checkBlocks');
const { faultText } = require('../../frameworkLib/faultText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ stores, callPlugin, spendGuard, settings }) => {
		const openStandard = makeOpenStandard({ callPlugin, settings });
		const readStandard = makeReadStandard({ callPlugin });
		const buildNodes = makeBuildNodes({ callPlugin });
		const describeHub = makeDescribeHub({ callPlugin });
		const makeLayers = makeMakeLayers({ callPlugin });

		// A step that waits for something, and a step that only works it out. Each adds what it gives to what is passed along,
		// and its warnings to the others'.
		const addResult = (args, { warningList = [], ...result } = {}) => ({ ...args, ...result, warningList: [...args.warningList, ...warningList] });
		const waitingStep = (stepFunction) => (args, next) => {
			stepFunction(args, (err, result) => next(err, addResult(args, result)));
		};
		const plainStep = (stepFunction) => (args, next) => {
			const { faultList = [], ...result } = stepFunction(args);
			next(faultText({ faultList }), addResult(args, result));
		};

		// --------------------------------------------------
		// THE STEPS

		const blockStepList = [
			waitingStep(openStandard),
			waitingStep(checkSnapshot),
			waitingStep(readStandard),
			plainStep(settleVersion),
			waitingStep(buildNodes),
			plainStep(addEmbedTextNodes),
			plainStep(numberSequences),
			plainStep(settleParents),
			waitingStep(describeHub),
			plainStep(makeHubCards),
			plainStep(pointToVectors),
			plainStep(writeBaseBlock),
			waitingStep(makeLayers),
			plainStep(checkBlocks),
		];

		const takeSteps = ({ stepList, standardKey, recipeName }, callback) => {
			const taskList = new taskListPlus();
			stepList.forEach((step) => taskList.push(step));
			pipeRunner(taskList.getList(), { standardKey, recipeName, embedder: settings.embedder, warningList: [] }, (err, args) => {
				callback(err && `${moduleName}: ${standardKey}: ${err}`, args);
			});
		};

		// --------------------------------------------------
		// MAKE THE BLOCKS IN MEMORY
		// This needs no database, so a bench test can compare them with the gold's.

		const makeBlocks = ({ standardKey }, callback) => {
			takeSteps({ stepList: blockStepList, standardKey }, callback);
		};

		// --------------------------------------------------
		// MAKE THEM, FIND THE VECTORS, AND SAVE IT ALL
		// The vectors come last: whatever can go wrong for nothing goes wrong before anything is paid.

		const run = ({ standardKey, recipeName }, callback) => {
			const voyageEmbedder = makeVoyageEmbedder({ embedderSettings: settings.embedder, environment: process.env });
			const findVectors = makeFindVectors({ stores, spendGuard, voyageEmbedder, embedderSettings: settings.embedder });

			const saveBlocks = ({ baseBlock, layerBlockList, vectorList }, saveCallback) => {
				const producedBy = `graphBuilder '${recipeName}'`;
				stores.saveForgeResult({ blockList: [baseBlock, ...layerBlockList], vectorList, producedBy }, saveCallback);
			};

			const stepList = [...blockStepList, waitingStep(findVectors), waitingStep(saveBlocks)];
			takeSteps({ stepList, standardKey, recipeName }, (err, args) => {
				if (err) {
					callback(err);
					return;
				}
				const { schemaBlockRefIdList, alreadySavedList, versionFacts } = args;
				const { nodeCount, edgeCount, hubCardCountByTier, skippedProperties } = args;
				const { savedVectorCount, boughtVectorCount, dollars, warningList, stats, pluginReports } = args;
				const [baseBlockRefId, ...layerBlockRefIdList] = schemaBlockRefIdList;
				const { version, versionSource } = versionFacts;
				callback('', {
					baseBlockRefId,
					layerBlockRefIdList,
					alreadySavedList,
					report: {
						standardKey,
						version,
						versionSource,
						nodeCount,
						edgeCount,
						hubCardCountByTier,
						skippedProperties,
						savedVectorCount,
						boughtVectorCount,
						dollars,
						warningList,
						stats,
						pluginReports,
					},
				});
			});
		};

		return { run, makeBlocks };
	};

module.exports = moduleFunction({ moduleName });
