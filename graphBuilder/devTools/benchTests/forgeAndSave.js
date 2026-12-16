'use strict';

// Runs the forge tool on one standard as the program does, with a spend limit of 0, and compares what it saved with the gold.
// It writes to the database that GRAPHBUILDER_SETTINGS names, so give it a copy of your own. One without blocks shows most:
//
//     node devTools/prepareDatabase/copyDatabase.js --settingsFilePath=PATH --newFolder=PATH -withoutBlocks
//     node --max-old-space-size=14000 devTools/benchTests/forgeAndSave.js --standardKey=case

process.global = { xLog: require('qtools-x-log') };

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { readSettings } = require('../../frameworkLib/router/lib/readSettings');
const { openStores } = require('../../frameworkLib/stores/stores');
const { openPluginCaller } = require('../../frameworkLib/pluginCaller/pluginCaller');
const makeSpendGuard = require('../../frameworkLib/spendGuard/spendGuard');
const { runAtMost } = require('../../frameworkLib/runAtMost');
const makeForgeTool = require('../../toolLib/forge/forge');
const { blockList } = require('../gold/goldAnswerKey.json');

const { values } = commandLineParser.getParameters();
const { standardKey = [] } = values;

const taskList = new taskListPlus();

// --------------------------------------------------
// OPEN WHAT THE TOOL NEEDS

taskList.push((args, next) => {
	if (standardKey.length !== 1 || !process.env.GRAPHBUILDER_SETTINGS) {
		next('give --standardKey, and GRAPHBUILDER_SETTINGS for a database of your own');
		return;
	}
	readSettings({ environment: process.env }, (err, settings) => next(err, { ...args, settings }));
});

taskList.push((args, next) => {
	openStores(args.settings.stores, (err, stores) => next(err, { ...args, stores }));
});

taskList.push((args, next) => {
	openPluginCaller(args.settings.plugins, (err, pluginCaller) => next(err, { ...args, ...pluginCaller }));
});

// --------------------------------------------------
// RUN IT

taskList.push((args, next) => {
	const { stores, settings, callPlugin } = args;
	const forge = makeForgeTool({ stores, callPlugin, spendGuard: makeSpendGuard({ spendLimit: 0 }), settings });
	forge.run({ standardKey: standardKey[0], recipeName: 'forgeAndSave' }, (err, result) => next(err, { ...args, result }));
});

// --------------------------------------------------
// READ BACK WHAT IT SAVED
// Opening a block checks its ID against its text, and the block itself.

taskList.push((args, next) => {
	const { baseBlockRefId, layerBlockRefIdList } = args.result;
	const worker = (schemaBlockRefId, done) => args.stores.getBlock({ schemaBlockRefId }, done);
	runAtMost({ limit: 1, itemList: [baseBlockRefId, ...layerBlockRefIdList], worker }, (err, savedList) =>
		next(err, { ...args, savedList }),
	);
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		console.error(`forgeAndSave: ${err}`);
		process.exitCode = 1;
		return;
	}
	const { savedList, result } = args;
	savedList.forEach(({ subject, schemaBlockRefId }) => {
		const isSame = blockList.some((goldBlock) => goldBlock.schemaBlockRefId === schemaBlockRefId);
		const saveText = result.alreadySavedList.includes(schemaBlockRefId) ? 'it was already there' : 'saved now';
		console.log(`${isSame ? 'same' : 'DIFFERENT'}  ${schemaBlockRefId}  ${subject}  ${saveText}`);
		process.exitCode = isSame ? process.exitCode : 1;
	});
	const { skippedProperties, warningList, pluginReports, ...shownReport } = result.report;
	console.log(JSON.stringify({ ...shownReport, skippedPropertyCount: (skippedProperties || []).length, warningList }));
	args.stores.close();
});
