'use strict';

// Has one standard of a recipe forged, and tells what the run's result and the manifest say of it.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../../runAtMost');
const { memberSentence } = require('../../../memberSentence');

// forgeStandard({ standardKey, recipeName, forge, stores }, callback)
//     -> { standardEntry, layerEntryList, memberList: [{ schemaBlockRefId, description }] }
const forgeStandard = ({ standardKey, recipeName, forge, stores }, callback) => {
	const taskList = new taskListPlus();

	// --------------------------------------------------
	// FORGE

	taskList.push((args, next) => {
		const localCallback = (err, forged) => next(err, { ...args, forged });
		forge.run({ standardKey, recipeName }, localCallback);
	});

	// --------------------------------------------------
	// WHAT THE BLOCKS ARE CALLED
	// A layer's version is only in its header. The blocks are still on the shelf, so this is quick.

	taskList.push((args, next) => {
		const { baseBlockRefId, layerBlockRefIdList } = args.forged;
		const schemaBlockRefIdList = [baseBlockRefId, ...layerBlockRefIdList];
		const localCallback = (err, blockRowList) => next(err, { ...args, blockRowList });
		stores.getBlockRowList({ schemaBlockRefIdList }, localCallback);
	});

	taskList.push((args, next) => {
		const openHeader = (schemaBlockRefId, done) =>
			stores.blockShelf.openBlock({ schemaBlockRefId }, (err, block) => done(err, block && block.header));
		const localCallback = (err, layerHeaderList) => next(err, { ...args, layerHeaderList });
		runAtMost({ limit: 1, itemList: args.forged.layerBlockRefIdList, worker: openHeader }, localCallback);
	});

	pipeRunner(taskList.getList(), {}, (err, { forged, blockRowList, layerHeaderList } = {}) => {
		if (err) {
			callback(err);
			return;
		}
		const isSaved = (schemaBlockRefId) => forged.alreadySavedList.includes(schemaBlockRefId);
		const headerList = [undefined, ...layerHeaderList];
		callback('', {
			standardEntry: {
				schemaBlockRefId: forged.baseBlockRefId,
				alreadySaved: isSaved(forged.baseBlockRefId),
				...forged.report,
			},
			layerEntryList: forged.layerBlockRefIdList.map((schemaBlockRefId, index) => ({
				standardKey,
				layerKey: layerHeaderList[index].layerKey,
				schemaBlockRefId,
				alreadySaved: isSaved(schemaBlockRefId),
			})),
			memberList: blockRowList.map(({ schemaBlockRefId, blockType, subject }, index) => ({
				schemaBlockRefId,
				description: memberSentence({ blockType, subject, recipeName, header: headerList[index] }),
			})),
		});
	});
};

module.exports = { forgeStandard };
