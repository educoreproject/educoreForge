'use strict';

// The graph's own example queries run. One marked `defect` gives rows, unless the graph has none of what it
// asks for: a manifest needn't be complete.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const ruleName = 'exampleQueries';
const readCypher = `
	MATCH (pattern:UsagePattern)
	RETURN pattern.patternName AS patternName, pattern.cypher AS cypher, pattern.zeroRowMeaning AS zeroRowMeaning,
		EXISTS { MATCH (n) WHERE pattern.entryLabel IN labels(n) } AS hasEntry
	ORDER BY patternName`;

const checkExampleQueries = ({ graphHandle }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		graphHandle.runQuery({ cypher: readCypher, readOnly: true }, (err, result) => next(err, { patternList: err ? [] : result.rowList }));
	});

	taskList.push(({ patternList }, next) => {
		const patternTaskList = new taskListPlus();
		patternList.forEach(({ patternName, cypher, zeroRowMeaning, hasEntry }) => {
			patternTaskList.push((args, patternNext) => {
				graphHandle.runQuery({ cypher, readOnly: true }, (err, result) => {
					const isEmpty = !err && result.rowList.length === 0 && zeroRowMeaning === 'defect';
					const wrongList = [...args.wrongList, ...(err ? [`${patternName}: ${err}`] : []), ...(isEmpty && hasEntry ? [`${patternName}: no rows`] : [])];
					const emptyText = `${patternName} gives no rows, and the graph has nothing it asks for`;
					const skippedList = isEmpty && !hasEntry ? [...args.skippedList, { ruleName, message: emptyText }] : args.skippedList;
					patternNext('', { wrongList, skippedList });
				});
			});
		});
		pipeRunner(patternTaskList.getList(), { wrongList: [], skippedList: [] }, next);
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { wrongList, skippedList } = args;
		const problem = { ruleName, message: 'example queries that fail', count: wrongList.length, exampleList: wrongList };
		callback('', { problemList: wrongList.length > 0 ? [problem] : [], skippedList });
	});
};

module.exports = { checkExampleQueries };
