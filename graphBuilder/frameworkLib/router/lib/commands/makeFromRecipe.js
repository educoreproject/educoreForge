'use strict';

// Makes what a recipe asks for: its standards, its bridges, a manifest of them, and perhaps a graph.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../../runAtMost');
const { checkDocker, makeGraph } = require('../makeGraph');
const { findManifestId } = require('../findWholeIds');
const { checkRecipe } = require('../checkRecipe');
const { readRecipe } = require('../recipe/readRecipe');
const { forgeStandard } = require('../recipe/forgeStandard');
const { bridgePair } = require('../recipe/bridgePair');

const { xLog } = process.global;

// Of two bases for one standard, which a manifest can have, the last counts.
const basesIn = ({ memberList }) =>
	Object.fromEntries(
		memberList
			.filter(({ blockType }) => blockType === 'standardBase')
			.map(({ subject, schemaBlockRefId }) => [subject.split('@')[0], schemaBlockRefId]),
	);

const moduleFunction =
	({ stores, callPlugin, listPlugins, toolByName, spendGuard }) =>
	({ recipePath, replay }, callback) => {
		const taskList = new taskListPlus();

		// --------------------------------------------------
		// READ THE RECIPE

		taskList.push((args, next) => {
			readRecipe({ recipePath }, (err, result) => next(err, { ...args, ...result }));
		});

		// --------------------------------------------------
		// OPEN THE MANIFEST IT STARTS FROM

		taskList.push((args, next) => {
			const localCallback = (err, startFromManifestId) => next(err, { ...args, startFromManifestId });
			findManifestId({ stores, shortId: args.recipe.startFromManifestId }, localCallback);
		});

		taskList.push((args, next) => {
			const { startFromManifestId } = args;
			if (startFromManifestId === undefined) {
				next('', { ...args, startingMemberList: [], baseBlockRefIdByStandardKey: {} });
				return;
			}
			stores.getManifest({ manifestId: startFromManifestId }, (err, { memberList: startingMemberList = [] } = {}) =>
				next(err, {
					...args,
					startingMemberList,
					baseBlockRefIdByStandardKey: basesIn({ memberList: startingMemberList }),
				}),
			);
		});

		// --------------------------------------------------
		// CAN IT BE MADE?

		taskList.push((args, next) => {
			const { recipe, baseBlockRefIdByStandardKey } = args;
			const localCallback = (err, pairingListList) => next(err, { ...args, pairingListList });
			checkRecipe({ recipe, baseBlockRefIdByStandardKey, callPlugin, listPlugins }, localCallback);
		});

		// --------------------------------------------------
		// CAN A GRAPH BE MADE?

		taskList.push((args, next) => {
			checkDocker({ replay: toolByName.replay, graphIsWanted: replay }, (err) => next(err, args));
		});

		// --------------------------------------------------
		// FORGE EACH STANDARD

		taskList.push((args, next) => {
			const { recipeName, standardList } = args.recipe;
			const worker = (standardKey, done) => {
				xLog.status(`forging ${standardKey}`);
				forgeStandard({ standardKey, recipeName, forge: toolByName.forge, stores }, done);
			};
			runAtMost({ limit: 1, itemList: standardList, worker }, (err, forgedList) => next(err, { ...args, forgedList }));
		});

		// --------------------------------------------------
		// BRIDGE EACH PAIR
		// A standard forged just now stands before the one in the starting manifest.

		taskList.push((args, next) => {
			const { recipe, forgedList, startingMemberList, pairingListList } = args;
			const { recipeName, standardList, bridgeList } = recipe;

			const baseBlockRefIdByStandardKey = { ...args.baseBlockRefIdByStandardKey };
			standardList.forEach((standardKey, index) => {
				baseBlockRefIdByStandardKey[standardKey] = forgedList[index].standardEntry.schemaBlockRefId;
			});
			const preferredBlockRefIdList = startingMemberList
				.filter(({ blockType }) => blockType === 'relationship')
				.map(({ schemaBlockRefId }) => schemaBlockRefId);

			const worker = ({ source, target, pairingList, ...otherJudge }, done) => {
				xLog.status(`bridging ${source} to ${target}`);
				const request = {
					baseBlockRefIdByStandardKey: {
						[source]: baseBlockRefIdByStandardKey[source],
						[target]: baseBlockRefIdByStandardKey[target],
					},
					preferredBlockRefIdList,
					recipeName,
					...otherJudge,
				};
				bridgePair({ source, target, pairingList, request, bridge: toolByName.bridge, stores }, done);
			};
			const itemList = bridgeList.map((pair, index) => ({ ...pair, pairingList: pairingListList[index] }));
			runAtMost({ limit: 1, itemList, worker }, (err, bridgedList) => next(err, { ...args, bridgedList }));
		});

		// --------------------------------------------------
		// MAKE THE MANIFEST

		taskList.push((args, next) => {
			const { recipe, recipeHash, recipeFileName, startFromManifestId, forgedList, bridgedList } = args;
			const memberList = [...forgedList, ...bridgedList].flatMap((made) => made.memberList);
			const request = {
				actionName: 'makeManifest',
				name: recipe.recipeName,
				description: recipe.description,
				recipeHash,
				recipeFileName,
				schemaBlockRefIdList: memberList.map(({ schemaBlockRefId }) => schemaBlockRefId),
				...(startFromManifestId && { startFromManifestId }),
				additive: false,
				memberDescriptionByRefId: Object.fromEntries(
					memberList.map(({ schemaBlockRefId, description }) => [schemaBlockRefId, description]),
				),
			};
			toolByName.manifestEditor.run(request, (err, manifest) => next(err, { ...args, manifest }));
		});

		// --------------------------------------------------
		// MAKE THE GRAPH, IF IT IS WANTED

		taskList.push((args, next) => {
			if (!replay) {
				next('', args);
				return;
			}
			const request = { replay: toolByName.replay, manifestId: args.manifest.manifestId };
			makeGraph(request, (err, graph) => next(err, { ...args, graph }));
		});

		pipeRunner(taskList.getList(), {}, (err, { manifest, forgedList, bridgedList, graph } = {}) => {
			if (err) {
				callback(err);
				return;
			}
			callback('', {
				...manifest,
				standardList: forgedList.map(({ standardEntry }) => standardEntry),
				layerList: forgedList.flatMap(({ layerEntryList }) => layerEntryList),
				pairingList: bridgedList.flatMap(({ pairingEntryList }) => pairingEntryList),
				spend: spendGuard.getTotals(),
				...(graph && { graph }),
			});
		});
	};

module.exports = moduleFunction;
