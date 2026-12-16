'use strict';

// Makes the base block of one standard and compares its ID with the gold's. It saves nothing.
//
//     node --max-old-space-size=14000 devTools/benchTests/forgeOne.js --standardKey=case --databaseFilePath=PATH
//
// When the ID is different it shows what differs from the gold's block, which it reads from the database.
// --shownCount=N shows N of each kind of difference instead of 10.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../../frameworkLib/stores/stores');
const { blockList } = require('../gold/goldAnswerKey.json');
const { showDifference } = require('../lib/showDifference');
const { openPluginCaller } = require('../../frameworkLib/pluginCaller/pluginCaller');
const makeForgeTool = require('../../toolLib/forge/forge');

const { values } = commandLineParser.getParameters();
const { standardKey = [], databaseFilePath = [], shownCount = ['10'] } = values;

const settings = {
	embedder: { model: 'voyage-4-large', dimensions: 1024 },
	plugins: { extraPluginFolderList: [] },
};

const taskList = new taskListPlus();

// --------------------------------------------------
// MAKE THE BLOCK

taskList.push((args, next) => {
	next(standardKey.length === 1 && databaseFilePath.length === 1 ? '' : 'give --standardKey and --databaseFilePath', args);
});

taskList.push((args, next) => {
	openPluginCaller(settings.plugins, (err, pluginCaller) => {
		next(err, { ...args, ...pluginCaller });
	});
});

taskList.push((args, next) => {
	makeForgeTool({ callPlugin: args.callPlugin, settings }).makeBlocks({ standardKey: standardKey[0] }, (err, made) => {
		next(err, { ...args, made });
	});
});

// --------------------------------------------------
// COMPARE IT WITH THE GOLD'S

taskList.push((args, next) => {
	const { baseBlock, nodeCount, edgeCount, warningList } = args.made;
	const goldBlock = blockList.find(({ subject }) => subject === baseBlock.subject);
	if (!goldBlock) {
		next(`the gold has no block named ${baseBlock.subject}`);
		return;
	}
	const isSame = goldBlock.schemaBlockRefId === baseBlock.schemaBlockRefId;
	warningList.forEach((warning) => console.log(`warning: ${warning}`));
	console.log(`${isSame ? 'same' : 'DIFFERENT'}  ${baseBlock.schemaBlockRefId}  ${baseBlock.subject}  ${nodeCount} nodes  ${edgeCount} edges`);
	next('', { ...args, baseBlock, goldBlock, isSame });
});

taskList.push((args, next) => {
	if (args.isSame) {
		next('', args);
		return;
	}
	openStores({ databaseFilePath: databaseFilePath[0] }, (openError, stores) => {
		if (openError) {
			next(openError);
			return;
		}
		stores.getBlock({ schemaBlockRefId: args.goldBlock.schemaBlockRefId }, (err, goldRow) => {
			stores.close();
			next(err, { ...args, goldRow });
		});
	});
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		console.error(`forgeOne: ${err}`);
		process.exitCode = 1;
		return;
	}
	if (!args.isSame) {
		const { lineList } = showDifference({
			firstName: 'made',
			secondName: 'gold',
			firstBuffer: args.baseBlock.blockBuffer,
			secondBuffer: args.goldRow.blockBuffer,
			shownCount: Number(shownCount[0]),
		});
		console.log(lineList.join('\n'));
		process.exitCode = 1;
	}
});
