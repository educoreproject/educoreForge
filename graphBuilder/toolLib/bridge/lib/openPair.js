'use strict';

// Opens the base blocks of two standards and asks the source how it links to the target.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const describeSide = ({ standardKey, block }) => {
	const [{ sourceName }] = block.nodeByStableId.values();
	const { version, embeddingModelVersion } = block.header;
	const { schemaBlockRefId } = block;
	return { standardKey, sourceName, version, embeddingModelVersion, schemaBlockRefId, block };
};

const openPair = (
	{ stores, callPlugin, sourceKey, targetKey, baseBlockRefIdByStandardKey },
	callback,
) => {
	const taskList = new taskListPlus();

	const openSide = ({ sideName, standardKey }) => (args, next) => {
		const schemaBlockRefId = baseBlockRefIdByStandardKey[standardKey];
		stores.blockShelf.openBlock({ schemaBlockRefId }, (err, block) =>
			next(err, err ? args : { ...args, [sideName]: describeSide({ standardKey, block }) }),
		);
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
		const { source, target, pairingList } = args;
		callback('', {
			pair: { source, target },
			pairingList: pairingList.filter(({ targetStandardKey }) => targetStandardKey === targetKey),
		});
	});
};

module.exports = { openPair };
