'use strict';

// Reads stored blocks into memory, shuffles their nodes and edges, writes them again and compares
// the IDs.
//
//     node --max-old-space-size=14000 devTools/benchTests/rewriteBlocks.js --databaseFilePath=PATH --subject=case@1_1_base
//
// Without --subject it does every block of the gold. One stored block has two edges that differ only
// in their properties, in the order that the older program happened to give them. It alone gets another ID.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../../frameworkLib/stores/stores');
const { writeBlockText, readWholeBlock } = require('../../frameworkLib/validators/lib/blockText/blockText');
const { blockList } = require('../gold/goldAnswerKey.json');

const subjectWithTiedEdges = 'educoredmeontology@0_4_base';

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
	next('', { ...args, chosenList, differentList: [] });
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
				nextBlock('', { ...blockArgs, differentList: [...blockArgs.differentList, ...(isSame ? [] : [subject])] });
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
	const { chosenList, differentList } = args;
	const unexpectedList = differentList.filter((subject) => subject !== subjectWithTiedEdges);
	console.log(`${chosenList.length - differentList.length} of ${chosenList.length} have the same ID`);
	console.log(`different and not expected to be: ${unexpectedList.join(', ') || 'none'}`);
	process.exitCode = unexpectedList.length === 0 ? 0 : 1;
	args.stores.close();
});
