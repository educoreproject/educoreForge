'use strict';

// Makes a manifest from blocks that are already saved, and perhaps a graph.

const crypto = require('crypto');

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { checkDocker, makeGraph } = require('../makeGraph');
const { findWholeIds, findManifestId } = require('../findWholeIds');

const shortLength = 8;

// The request stands in for a recipe, so its hash does too. The names are in alphabetical order.
const hashRequest = ({ additive, manifestId, schemaBlockList }) =>
	crypto.createHash('sha256').update(JSON.stringify({ additive, manifestId, schemaBlockList })).digest('hex');

const describeRequest = ({ schemaBlockList, startingManifest }) => {
	const listText = `Made from a list of ${schemaBlockList.length} blocks`;
	return startingManifest
		? `${listText}, starting from ${startingManifest.name} (${startingManifest.manifestId.slice(0, shortLength)})`
		: listText;
};

const moduleFunction =
	({ stores, toolByName }) =>
	(command, callback) => {
		const { additive, replay } = command;
		const taskList = new taskListPlus();

		// --------------------------------------------------
		// THE WHOLE IDS

		taskList.push((args, next) => {
			const localCallback = (err, schemaBlockList) => next(err, { ...args, schemaBlockList });
			findWholeIds({ stores, kind: 'block', shortIdList: command.schemaBlockList }, localCallback);
		});

		taskList.push((args, next) => {
			const localCallback = (err, manifestId) => next(err, { ...args, manifestId });
			findManifestId({ stores, shortId: command.manifestId }, localCallback);
		});

		// --------------------------------------------------
		// CAN A GRAPH BE MADE?

		taskList.push((args, next) => {
			checkDocker({ replay: toolByName.replay, graphIsWanted: replay }, (err) => next(err, args));
		});

		// --------------------------------------------------
		// THE STARTING MANIFEST, FOR ITS NAME

		taskList.push((args, next) => {
			const { manifestId } = args;
			if (manifestId === undefined) {
				next('', args);
				return;
			}
			stores.getManifest({ manifestId }, (err, startingManifest) => next(err, { ...args, startingManifest }));
		});

		// --------------------------------------------------
		// MAKE THE MANIFEST

		taskList.push((args, next) => {
			const { schemaBlockList, manifestId, startingManifest } = args;
			const recipeHash = hashRequest({ additive, manifestId, schemaBlockList });
			const request = {
				actionName: 'makeManifest',
				name: `manifest_${recipeHash.slice(0, shortLength)}`,
				description: describeRequest({ schemaBlockList, startingManifest }),
				recipeHash,
				recipeFileName: '',
				schemaBlockRefIdList: schemaBlockList,
				...(manifestId && { startFromManifestId: manifestId }),
				additive,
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

		pipeRunner(taskList.getList(), {}, (err, { manifest, graph } = {}) =>
			callback(err, { ...manifest, ...(graph && { graph }) }),
		);
	};

module.exports = moduleFunction;
