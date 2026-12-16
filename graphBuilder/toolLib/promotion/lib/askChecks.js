'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const checkByName = {
	soundGraph: require('./checks/soundGraph'),
	rebuiltSources: require('./checks/rebuiltSources'),
	testJudge: require('./checks/testJudge'),
	nothingMissing: require('./checks/nothingMissing'),
};

// Asks the checks one after another. Each is asked, also when an earlier one has refused, so that one try says everything that is
// wrong. Nothing is written on the graph.
//
//     gives { checkList: [{ checkName, passed, reasonList }], noteList, changedMemberList, roundTripList }
const askChecks =
	({ graphAccess, callPlugin, standardKeyList, settings, validateGraph }) =>
	({ checkNameList, ...question }, callback) => {
		const { xLog } = process.global;
		const taskList = new taskListPlus();

		checkNameList.forEach((checkName) => {
			taskList.push((args, next) => {
				const request = { ...question, graphAccess, callPlugin, standardKeyList, settings, validateGraph };
				checkByName[checkName](request, (err, answer) => {
					if (err) {
						next(err);
						return;
					}
					const { reasonList, ...found } = answer;
					const passed = reasonList.length === 0;
					xLog.status(`${checkName}: ${passed ? 'passed' : `refused, for ${reasonList.length} reasons: ${reasonList.slice(0, 3).join('; ')}`}`);
					next('', { ...args, ...found, checkList: [...args.checkList, { checkName, passed, reasonList }] });
				});
			});
		});

		const firstArgs = { checkList: [], noteList: [], changedMemberList: [], roundTripList: [] };
		pipeRunner(taskList.getList(), firstArgs, callback);
	};

module.exports = { askChecks };
