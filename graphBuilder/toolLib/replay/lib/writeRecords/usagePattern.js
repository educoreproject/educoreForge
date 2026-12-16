'use strict';

// The example queries a newcomer can start with, and how many rows each gives here.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { lateAttestation } = require('./buildAttestation');
const { makeRecord, makeRecordEdge, passportRef } = require('./recordShapes');
const { queryList } = require('../exampleQueries.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const gate = 'usagePatternVerification';

// countField is emitTimeRowCount before the passport is there, and finishTimeRowCount after
const runQueries = ({ graphHandle, countField }, callback) => {
	const taskList = new taskListPlus();

	queryList.forEach((oneQuery) => {
		taskList.push((args, next) => {
			const countRows = `MATCH (n:\`${oneQuery.entryLabel}\`) RETURN count(n) AS entryCount`;
			graphHandle.runQuery({ cypher: oneQuery.cypher, readOnly: true }, (err, result) => {
				graphHandle.runQuery({ cypher: countRows, readOnly: true }, (countErr, countResult) => {
					if (err || countErr) {
						next(`${moduleName}: ${oneQuery.patternName}: ${err || countErr}`);
						return;
					}
					const [{ entryCount }] = countResult.rowList;
					next('', { ranList: [...args.ranList, { ...oneQuery, entryCount, rowCount: result.rowList.length }] });
				});
			});
		});
	});

	pipeRunner(taskList.getList(), { ranList: [] }, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const nodeList = args.ranList.map(({ entryCount, rowCount, ...oneQuery }) =>
			makeRecord({
				label: 'UsagePattern',
				stableId: `usagePattern:${oneQuery.patternName}`,
				propertyByName: { ...oneQuery, [countField]: rowCount },
			}),
		);
		callback('', { nodeList, edgeList: [], ranList: args.ranList });
	});
};

// No rows is wrong when the query is marked so, unless the graph has none of what it asks for: a manifest
// needn't be complete.
const judgeRuns = ({ ranList }) => {
	const emptyList = ranList.filter(({ rowCount }) => rowCount === 0);
	const wrongList = emptyList.filter(({ zeroRowMeaning, entryCount }) => zeroRowMeaning === 'defect' && entryCount > 0);
	const verifiedCount = ranList.length - emptyList.length;
	const emptyText = emptyList.length > 0 ? ` No rows: ${emptyList.map(({ patternName }) => patternName).join(', ')}.` : '';
	return {
		verdict: wrongList.length > 0 ? 'fail' : 'pass',
		...{ exemplarCount: ranList.length, verifiedCount },
		detail: `${ranList.length} example queries were run on the finished graph, and ${verifiedCount} gave rows.${emptyText}`,
	};
};

const usagePattern = ({ graphHandle }, callback) => runQueries({ graphHandle, countField: 'emitTimeRowCount' }, callback);

const verifyUsagePattern = ({ graphHandle }, callback) => {
	runQueries({ graphHandle, countField: 'finishTimeRowCount' }, (err, result) => {
		if (err) {
			callback(err);
			return;
		}
		const attestation = lateAttestation({ gate, saying: judgeRuns(result) });
		const edgeList = [makeRecordEdge({ edgeType: 'ATTESTS', fromRef: passportRef, toRef: attestation.recordRef })];
		callback('', { nodeList: [...result.nodeList, attestation], edgeList });
	});
};

module.exports = { usagePattern, verifyUsagePattern, judgeRuns };
