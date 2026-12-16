'use strict';

// Asks the source which links it states to the target, and the target which of its nodes each means.
// Gives { statedLinkList }, each with its targetStableId, or null where the target has no such node.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readStatedLinks = ({ callPlugin, pairing, pair }, callback) => {
	const { source, target } = pair;
	const callBridge = ({ standardKey, methodName, request }, whenCalled) =>
		callPlugin({ pluginKind: 'bridge', pluginName: standardKey, methodName, request }, whenCalled);
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const blockByStandardKey = {
			[source.standardKey]: source.block,
			[target.standardKey]: target.block,
		};
		const request = { pairing, blockByStandardKey };
		callBridge({ standardKey: source.standardKey, methodName: 'findStatedLinks', request }, (err, result) =>
			next(err, { ...args, ...result }),
		);
	});

	taskList.push((args, next) => {
		const request = {
			statedTargetList: args.statedLinkList.map(({ statedTarget }) => statedTarget),
			block: target.block,
		};
		callBridge({ standardKey: target.standardKey, methodName: 'resolveStatedTarget', request }, (err, result) =>
			next(err, { ...args, ...result }),
		);
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { statedLinkList, targetStableIdList } = args;
		callback('', {
			statedLinkList: statedLinkList.map((statedLink, index) => ({
				...statedLink,
				targetStableId: targetStableIdList[index],
			})),
		});
	});
};

module.exports = { readStatedLinks };
