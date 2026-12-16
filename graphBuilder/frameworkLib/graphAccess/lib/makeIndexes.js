'use strict';

// The uniqueness rules, made before anything is loaded, and the search indexes, made after.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { vectorIndexSlotTable, fulltextIndexDeclaration } = require('../../validators/graph/graphContract.json');
const uniquenessRuleList = require('./uniquenessRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// THE STATEMENTS

const makeConstraintCypher = ({ constraintName, label, propertyNameList }) => {
	const propertyText = propertyNameList.map((oneName) => `n.${oneName}`).join(', ');
	return `CREATE CONSTRAINT ${constraintName} FOR (n:${label}) REQUIRE (${propertyText}) IS UNIQUE`;
};

const makeVectorIndexList = ({ graphName, embeddingDims }) =>
	Object.keys(vectorIndexSlotTable).map((vectorPropertyName) => {
		const { label, indexNameSuffix } = vectorIndexSlotTable[vectorPropertyName];
		const indexName = `${graphName}${indexNameSuffix}`;
		const cypher = `
			CREATE VECTOR INDEX \`${indexName}\` FOR (n:${label}) ON (n.${vectorPropertyName})
			OPTIONS {indexConfig: {\`vector.dimensions\`: ${embeddingDims}, \`vector.similarity_function\`: 'cosine'}}`;
		return { indexName, cypher };
	});

const makeTextIndex = ({ graphName }) => {
	const { label, propertyNameList, analyzer, indexNameSuffix } = fulltextIndexDeclaration;
	const indexName = `${graphName}${indexNameSuffix}`;
	const propertyText = propertyNameList.map((oneName) => `n.${oneName}`).join(', ');
	const cypher = `
		CREATE FULLTEXT INDEX \`${indexName}\` FOR (n:${label}) ON EACH [${propertyText}]
		OPTIONS {indexConfig: {\`fulltext.analyzer\`: '${analyzer}'}}`;
	return { indexName, cypher };
};

// --------------------------------------------------
// RUN SOME, ONE AFTER THE OTHER

const runAll = ({ graphHandle, queryList }, callback) => {
	const taskList = new taskListPlus();

	queryList.forEach((oneQuery) => {
		taskList.push((args, next) => {
			graphHandle.runQuery(oneQuery, (err) => next(err && `${moduleName}: ${err}`, args));
		});
	});

	pipeRunner(taskList.getList(), {}, (err) => callback(err));
};

// --------------------------------------------------
// WHAT graphAccess OFFERS

const makeConstraints = ({ graphHandle }, callback) => {
	const queryList = uniquenessRuleList.map((oneRule) => ({ cypher: makeConstraintCypher(oneRule) }));
	runAll({ graphHandle, queryList }, callback);
};

// graphName is the name that goes in the indexes: promotion makes them for a name the graph has yet to get.
// Without embeddingDims there are no vectors, and so no vector indexes.
const makeSearchIndexes = ({ graphSettings }) => ({ graphHandle, graphName, embeddingDims }, callback) => {
	const vectorIndexList = embeddingDims ? makeVectorIndexList({ graphName, embeddingDims }) : [];
	const indexList = [...vectorIndexList, makeTextIndex({ graphName })];
	const waitCypher = `CALL db.awaitIndexes(${graphSettings.readyTimeoutSeconds})`;
	const queryList = [...indexList, { cypher: waitCypher }].map(({ cypher }) => ({ cypher }));

	runAll({ graphHandle, queryList }, (err) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', {
			indexNameList: indexList.map((oneIndex) => oneIndex.indexName),
			vectorIndexNameList: vectorIndexList.map((oneIndex) => oneIndex.indexName),
		});
	});
};

const dropSearchIndexes = ({ graphHandle }, callback) => {
	const cypher = `SHOW INDEXES YIELD name, type WHERE type IN ['VECTOR', 'FULLTEXT'] RETURN name`;

	graphHandle.runQuery({ cypher }, (err, result) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const queryList = result.rowList.map(({ name }) => ({ cypher: `DROP INDEX \`${name}\`` }));
		runAll({ graphHandle, queryList }, callback);
	});
};

module.exports = { makeConstraints, makeSearchIndexes, dropSearchIndexes };
