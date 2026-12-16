'use strict';

// Makes the blocks of one standard, the base and its layers, and compares their IDs with the gold's. It saves nothing.
//
//     node --max-old-space-size=14000 devTools/benchTests/forgeOne.js --standardKey=case --databaseFilePath=PATH
//
// When the ID is different it shows what differs from the gold's block, which it reads from the database.
// --shownCount=N shows N of each kind of difference instead of 10.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { runAtMost } = require('../../frameworkLib/runAtMost');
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
// COMPARE THEM WITH THE GOLD'S

taskList.push((args, next) => {
	const { baseBlock, layerBlockList, warningList } = args.made;
	warningList.forEach((warning) => console.log(`warning: ${warning}`));
	const comparedList = [baseBlock, ...layerBlockList].map((block) => {
		const goldBlock = blockList.find(({ subject }) => subject === block.subject);
		const isSame = !!goldBlock && goldBlock.schemaBlockRefId === block.schemaBlockRefId;
		const verdict = isSame ? 'same' : 'DIFFERENT';
		console.log(`${verdict}  ${block.schemaBlockRefId}  ${block.subject}  ${block.nodeByStableId.size} nodes  ${block.edgeList.length} edges`);
		return { block, goldBlock, isSame };
	});
	const nameless = comparedList.find(({ goldBlock }) => !goldBlock);
	next(nameless ? `the gold has no block named ${nameless.block.subject}` : '', {
		...args,
		differentList: comparedList.filter(({ isSame }) => !isSame),
	});
});

taskList.push((args, next) => {
	if (args.differentList.length === 0) {
		next('', args);
		return;
	}
	openStores({ databaseFilePath: databaseFilePath[0] }, (openError, stores) => {
		if (openError) {
			next(openError);
			return;
		}
		const showOne = ({ block, goldBlock }, done) => {
			stores.getBlock({ schemaBlockRefId: goldBlock.schemaBlockRefId }, (err, goldRow) => {
				if (err) {
					done(err);
					return;
				}
				const { lineList } = showDifference({
					firstName: 'made',
					secondName: 'gold',
					firstBuffer: block.blockBuffer,
					secondBuffer: goldRow.blockBuffer,
					shownCount: Number(shownCount[0]),
				});
				console.log([block.subject, ...lineList].join('\n'));
				done('');
			});
		};
		runAtMost({ limit: 1, itemList: args.differentList, worker: showOne }, (err) => {
			stores.close();
			next(err, args);
		});
	});
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		console.error(`forgeOne: ${err}`);
	}
	process.exitCode = err || args.differentList.length > 0 ? 1 : 0;
});
