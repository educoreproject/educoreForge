'use strict';

// Is this a graph of ours, and is it whole? It only reads, and only the graph.
//
//     validate({ graphHandle }, callback)
//         gives { problemList: [{ ruleName, message, count, exampleList }], skippedList: [{ ruleName, message }] }
//
// skippedList has what an incomplete manifest left out, so that a rule couldn't be tried on it.

const crypto = require('crypto');
const fs = require('fs');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { runQueryRules } = require('./lib/queryRules');
const { checkIndexes } = require('./lib/indexRules');
const { checkRecordFields } = require('./lib/fieldRules');
const { checkExampleQueries } = require('./lib/exampleQueryRule');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const contractHash = crypto.createHash('sha256').update(fs.readFileSync(require.resolve('./graphContract.json'))).digest('hex');

const passportCypher = `MATCH (passport:GraphProvenance) RETURN properties(passport) AS passport`;

const ruleSetList = [runQueryRules, checkIndexes, checkRecordFields, checkExampleQueries];

const validate = ({ graphHandle }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		graphHandle.runQuery({ cypher: passportCypher, readOnly: true }, (err, result) => {
			if (err) {
				next(err);
				return;
			}
			const passport = result.rowList.length > 0 ? result.rowList[0].passport : {};
			if (passport.graphContractSha256 && passport.graphContractSha256 !== contractHash) {
				// its other rules are older too, so nothing more can be said
				const message = 'made under another version of the rules';
				const problem = { ruleName: 'graphContract', message, count: 1, exampleList: [passport.graphContractSha256] };
				next('skipRestOfPipe', { ...args, problemList: [problem] });
				return;
			}
			next('', { ...args, passport });
		});
	});

	ruleSetList.forEach((checkRuleSet) => {
		taskList.push((args, next) => {
			checkRuleSet({ graphHandle, passport: args.passport }, (err, result) => {
				if (err) {
					next(err);
					return;
				}
				const { problemList, skippedList = [] } = result;
				next('', {
					...args,
					problemList: [...args.problemList, ...problemList],
					skippedList: [...args.skippedList, ...skippedList],
				});
			});
		});
	});

	pipeRunner(taskList.getList(), { problemList: [], skippedList: [] }, (err, args) => {
		if (err && err !== 'skipRestOfPipe') {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const { problemList, skippedList } = args;
		callback('', { problemList, skippedList });
	});
};

module.exports = { validate };
