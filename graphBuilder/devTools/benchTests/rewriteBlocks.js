'use strict';

// Reads stored blocks into memory, shuffles their nodes and edges, writes them again and compares
// the IDs.
//
//     node --max-old-space-size=14000 devTools/benchTests/rewriteBlocks.js --databaseFilePath=PATH --subject=case@1_1_base
//
// Without --subject it does every block of the gold.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../../frameworkLib/stores/stores');
const { writeBlockText, readWholeBlock } = require('../../frameworkLib/validators/lib/blockText/blockText');
const { blockList } = require('../gold/goldAnswerKey.json');

const { values } = commandLineParser.getParameters();

const shuffle = (list) => {
	const shuffledList = [...list];
	for (let index = shuffledList.length - 1; index > 0; index -= 1) {
		const otherIndex = Math.floor(Math.random() * (index + 1));
		[shuffledList[index], shuffledList[otherIndex]] = [shuffledList[otherIndex], shuffledList[index]];
	}
	return shuffledList;
};

const rewriteBlock = ({ blockRow }) => {
	const { header, nodeByStableId, edgeList, requiredSchemaBlockRefIdList } = readWholeBlock({ blockRow });
	return writeBlockText({
		header,
		nodeList: shuffle(nodeByStableId.values()),
		edgeList: shuffle(edgeList),
		requiredSchemaBlockRefIdList,
	});
};

const taskList = new taskListPlus();

// --------------------------------------------------
// CHOOSE THE BLOCKS

taskList.push((args, next) => {
	const subjectList = values.subject;
	const chosenList = blockList.filter(({ subject }) => !subjectList || subjectList.includes(subject));
	if (chosenList.length === 0) {
		next(`no block of the gold is named ${subjectList.join(', ')}`);
		return;
	}
	console.log(`writing ${chosenList.length} of the gold's ${blockList.length} blocks again`);
	next('', { ...args, chosenList, sameCount: 0 });
});

taskList.push((args, next) => {
	openStores({ databaseFilePath: args.databaseFilePath }, (err, stores) => next(err, { ...args, stores }));
});

// --------------------------------------------------
// WRITE EACH AGAIN

taskList.push((args, next) => {
	const blockTaskList = new taskListPlus();
	args.chosenList.forEach(({ schemaBlockRefId, subject }) => {
		blockTaskList.push((blockArgs, nextBlock) => {
			args.stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
				if (err) {
					nextBlock(err);
					return;
				}
				const { block, nodeCount, edgeCount } = rewriteBlock({ blockRow });
				const isSame = block.schemaBlockRefId === schemaBlockRefId && block.subject === subject && block.version === blockRow.version;
				console.log(
					`${isSame ? 'same' : 'DIFFERENT'}  ${block.schemaBlockRefId.slice(0, 8)}  ${nodeCount} nodes  ${edgeCount} edges  ${block.subject}`,
				);
				nextBlock('', { ...blockArgs, sameCount: blockArgs.sameCount + (isSame ? 1 : 0) });
			});
		});
	});
	pipeRunner(blockTaskList.getList(), args, next);
});

pipeRunner(taskList.getList(), { databaseFilePath: values.databaseFilePath?.[0] }, (err, args) => {
	if (err) {
		console.error(`rewriteBlocks: ${err}`);
		process.exitCode = 1;
		return;
	}
	console.log(`${args.sameCount} of ${args.chosenList.length} have the same ID`);
	args.stores.close();
});
