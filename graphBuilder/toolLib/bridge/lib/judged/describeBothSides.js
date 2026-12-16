'use strict';

// Asks each standard to describe its own: the source the elements asked about, the target every card
// that was found.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const describeBothSides = ({ callPlugin, pairing, pair, subjectList, cardStableIdList }, callback) => {
	const taskList = new taskListPlus();

	const describe = ({ resultName, side, standard, elementList }) =>
		taskList.push((args, next) => {
			const request = { pairing, side, elementList, block: standard.block };
			const call = { pluginKind: 'bridge', pluginName: standard.standardKey, methodName: 'describeElements', request };
			callPlugin(call, (err, result) =>
				next(err, err ? args : { ...args, [resultName]: result.descriptionList }),
			);
		});

	describe({
		resultName: 'subjectDescriptionList',
		side: 'subject',
		standard: pair.source,
		elementList: subjectList.map(({ stableId, contextName }) => ({ stableId, contextName })),
	});
	describe({
		resultName: 'cardDescriptionList',
		side: 'candidate',
		standard: pair.target,
		elementList: cardStableIdList.map((stableId) => ({ stableId, contextName: null })),
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { subjectDescriptionList, cardDescriptionList } = args;
		const cardDescriptionByStableId = new Map(
			cardDescriptionList.map((description) => [description.stableId, description]),
		);
		callback('', { subjectDescriptionList, cardDescriptionByStableId });
	});
};

module.exports = { describeBothSides };
