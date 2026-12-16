'use strict';

// The rules that are one query each. They are in graph.rules.json.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const contract = require('../graphContract.json');
const { ruleList } = require('../graph.rules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const { channelA, channelB } = contract.attestationGateListByChannel;
const parameters = {
	matchTypeList: contract.userEdgeRule.matchRelationTypeList,
	integerNameList: contract.integerValuedPropertyNameList,
	listNameList: contract.listValuedPropertyNameList,
	gateList: [...channelA, ...channelB],
	verdictList: contract.buildAttestationVerdictList,
};

// the graph counts them, and only ten come back
const makeCountCypher = (lineList) => `
	CALL () { ${lineList.join(' ')} }
	RETURN count(offender) AS count, collect(offender)[..10] AS exampleList`;

const runQueryRules = ({ graphHandle }, callback) => {
	const taskList = new taskListPlus();

	ruleList.forEach(({ ruleName, message, cypher }) => {
		taskList.push((args, next) => {
			graphHandle.runQuery({ cypher: makeCountCypher(cypher), parameters, readOnly: true }, (err, result) => {
				if (err) {
					next(`${moduleName}: ${ruleName}: ${err}`);
					return;
				}
				const [{ count, exampleList }] = result.rowList;
				const foundList = count > 0 ? [{ ruleName, message, count, exampleList }] : [];
				next('', { ...args, problemList: [...args.problemList, ...foundList] });
			});
		});
	});

	ruleList
		.filter(({ skippedCypher }) => skippedCypher)
		.forEach(({ ruleName, skippedCypher }) => {
			taskList.push((args, next) => {
				graphHandle.runQuery({ cypher: skippedCypher.join(' '), parameters, readOnly: true }, (err, result) => {
					if (err) {
						next(`${moduleName}: ${ruleName}: ${err}`);
						return;
					}
					const foundList = result.rowList.map(({ skipped }) => ({ ruleName, message: skipped }));
					next('', { ...args, skippedList: [...args.skippedList, ...foundList] });
				});
			});
		});

	pipeRunner(taskList.getList(), { problemList: [], skippedList: [] }, callback);
};

module.exports = { runQueryRules };
