'use strict';

// Opens the base blocks of two standards and asks the source how it links to the target.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { choosePairings } = require('../../../frameworkLib/choosePairings');

const describeSide = ({ standardKey, block }) => {
	const [{ sourceName }] = block.nodeByStableId.values();
	const { version, embeddingModelVersion } = block.header;
	const { schemaBlockRefId } = block;
	return { standardKey, sourceName, version, embeddingModelVersion, schemaBlockRefId, block };
};

const findBaseFault = ({ standardKey, block: { header, schemaBlockRefId } }) =>
	header.blockType === 'standardBase' && header.standardKey === standardKey
		? ''
		: `the block ${schemaBlockRefId} is not a base block of ${standardKey}`;

const openPair = (
	{ stores, callPlugin, sourceKey, targetKey, baseBlockRefIdByStandardKey, otherJudge },
	callback,
) => {
	const taskList = new taskListPlus();

	const openSide = ({ sideName, standardKey }) => (args, next) => {
		const schemaBlockRefId = baseBlockRefIdByStandardKey[standardKey];
		stores.blockShelf.openBlock({ schemaBlockRefId }, (err, block) => {
			const fault = err || findBaseFault({ standardKey, block });
			next(fault, fault ? args : { ...args, [sideName]: describeSide({ standardKey, block }) });
		});
	};
	taskList.push(openSide({ sideName: 'source', standardKey: sourceKey }));
	taskList.push(openSide({ sideName: 'target', standardKey: targetKey }));

	taskList.push((args, next) => {
		const listRequest = { pluginKind: 'bridge', pluginName: sourceKey, methodName: 'listPairings' };
		callPlugin(listRequest, (err, result) => next(err, { ...args, ...result }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { source, target } = args;
		const { fault, pairingList } = choosePairings({
			pairingList: args.pairingList,
			source: sourceKey,
			target: targetKey,
			...otherJudge,
		});
		callback(fault, { pair: { source, target }, pairingList });
	});
};

module.exports = { openPair };
