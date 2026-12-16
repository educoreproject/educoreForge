'use strict';

// Writes the graph's records about itself. A record has no _source, and some have no stableId, so each is
// found by its recordRef: a label, a property and that property's value. One that is there already gets these
// values as well. Unlike a link from a block, an edge with a missing end is an error here.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { toGraphValues } = require('./toGraphValues');
const { writeInBatches, groupBy } = require('./writeInBatches');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const textOfRef = ({ label, propertyName }) => `${label}.${propertyName}`;
const matchText = ({ variableName, recordRef, rowName }) =>
	`(${variableName}:\`${recordRef.label}\` {\`${recordRef.propertyName}\`: row.${rowName}})`;

// `describe` is for the message
const makeValues = ({ propertyByName, describe }) => {
	const { problem, graphValueByName } = toGraphValues(propertyByName);
	return problem ? { problem: `${moduleName}: ${describe}: ${problem}` } : { graphValueByName };
};

// --------------------------------------------------
// NODES

const makeNodeRow = ({ recordRef, propertyByName }) => {
	const { propertyName, propertyValue } = recordRef;
	const { problem, graphValueByName } = makeValues({ propertyByName, describe: propertyValue });
	return problem ? { problem } : { row: { refValue: propertyValue, properties: { ...graphValueByName, [propertyName]: propertyValue } } };
};

const makeNodeCypher = ({ recordRef, labels }) => `
	UNWIND $batch AS row
	MERGE ${matchText({ variableName: 'n', recordRef, rowName: 'refValue' })}
	SET n += row.properties, n:${labels.map((oneLabel) => `\`${oneLabel}\``).join(':')}`;

// --------------------------------------------------
// EDGES

const makeEdgeRow = ({ edgeType, fromRef, toRef, propertyByName }) => {
	const describe = `edge ${fromRef.propertyValue} ${edgeType} ${toRef.propertyValue}`;
	const { problem, graphValueByName } = makeValues({ propertyByName, describe });
	const row = { fromValue: fromRef.propertyValue, toValue: toRef.propertyValue, properties: graphValueByName };
	return problem ? { problem } : { row };
};

const makeEdgeCypher = ({ edgeType, fromRef, toRef }) => `
	UNWIND $batch AS row
	MATCH ${matchText({ variableName: 'from', recordRef: fromRef, rowName: 'fromValue' })}
	MATCH ${matchText({ variableName: 'to', recordRef: toRef, rowName: 'toValue' })}
	MERGE (from)-[r:\`${edgeType}\`]->(to)
	SET r += row.properties
	RETURN row.fromValue AS fromValue, row.toValue AS toValue`;

const findMissing = ({ edgeList, returnedRowList }) => {
	const writtenNames = new Set(returnedRowList.map(({ fromValue, toValue }) => `${fromValue} ${toValue}`));
	return edgeList.find(({ fromRef, toRef }) => !writtenNames.has(`${fromRef.propertyValue} ${toRef.propertyValue}`));
};

// --------------------------------------------------
// writeRecords({ graphHandle, nodeList, edgeList }, callback)

const writeRecords = ({ graphHandle, nodeList, edgeList }, callback) => {
	const taskList = new taskListPlus();

	const nodeGroups = groupBy({ itemList: nodeList, nameOf: ({ recordRef, labels }) => `${textOfRef(recordRef)} ${labels}` });
	nodeGroups.forEach((itemList) => {
		taskList.push((args, next) => {
			writeInBatches({ graphHandle, cypher: makeNodeCypher(itemList[0]), itemList, makeRow: makeNodeRow }, (err) => next(err, args));
		});
	});

	const nameOf = ({ edgeType, fromRef, toRef }) => `${textOfRef(fromRef)} ${edgeType} ${textOfRef(toRef)}`;
	groupBy({ itemList: edgeList, nameOf }).forEach((itemList, groupName) => {
		taskList.push((args, next) => {
			writeInBatches({ graphHandle, cypher: makeEdgeCypher(itemList[0]), itemList, makeRow: makeEdgeRow }, (err, result) => {
				const missing = !err && findMissing({ edgeList: itemList, returnedRowList: result.returnedRowList });
				const missingText = missing && `${missing.fromRef.propertyValue} or ${missing.toRef.propertyValue} isn't in the graph`;
				next(err || (missing ? `${moduleName}: ${groupName}: ${missingText}` : ''), args);
			});
		});
	});

	pipeRunner(taskList.getList(), {}, (err) => callback(err));
};

module.exports = { writeRecords };
