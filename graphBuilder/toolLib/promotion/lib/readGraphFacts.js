'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const firstRow = ([row = {}]) => row;

const queryList = [
	{
		factName: 'passport',
		cypher: 'MATCH (p:GraphProvenance) RETURN properties(p) AS passport',
		makeFact: (rowList) => firstRow(rowList).passport,
	},
	{
		factName: 'standardRootList',
		cypher: `
			MATCH (r:ForgedNode) WHERE r.role = 'DmeStandardRoot'
			RETURN r._source AS sourceName, r.standardKey AS standardKey, r.snapshotKey AS snapshotKey,
				r.standardName AS standardName, r.standardFamily AS standardFamily, r.version AS version
			ORDER BY standardKey, r.stableId`,
	},
	{
		factName: 'layerRootList',
		cypher: `
			MATCH (r:ForgedNode) WHERE r.role = 'DmeLayerRoot'
			RETURN r._source AS sourceName, r.layerKey AS layerKey, r.snapshotKey AS snapshotKey
			ORDER BY sourceName, layerKey, r.stableId`,
	},
	{
		factName: 'hubNameList',
		cypher: 'MATCH (h:HubDefinition) RETURN h.hubName AS hubName ORDER BY hubName',
		makeFact: (rowList) => rowList.map(({ hubName }) => hubName),
	},
	{
		factName: 'memberList',
		cypher: `
			MATCH (b:RecipeBlock)
			RETURN b.subject AS subject, b.schemaBlockRefId AS schemaBlockRefId, b.kind AS blockType,
				b.requiresSchemaBlockRefIdList AS requiredSchemaBlockRefIdList
			ORDER BY b.position`,
	},
	{
		factName: 'forgeCensus',
		cypher: `MATCH (a:BuildAttestation {gate: 'forgeCensus'}) RETURN a.verdict AS verdict, a.detail AS detail`,
		makeFact: firstRow,
	},
];

// What the graph says of itself, for the checks and for the result's file. Only records and roots are read.
const readGraphFacts = ({ graphHandle }, callback) => {
	const taskList = new taskListPlus();

	queryList.forEach(({ factName, cypher, makeFact = (rowList) => rowList }) => {
		taskList.push((args, next) => {
			graphHandle.runQuery({ cypher, readOnly: true }, (err, result) => {
				if (err) {
					next(`${moduleName}: ${factName}: ${err}`);
					return;
				}
				next('', { ...args, [factName]: makeFact(result.rowList) });
			});
		});
	});

	pipeRunner(taskList.getList(), {}, (err, graphFacts) => {
		if (!err && !graphFacts.passport) {
			callback(`${moduleName}: ${graphHandle.graphName} has no passport, so it isn't a graph of ours`);
			return;
		}
		callback(err, graphFacts);
	});
};

module.exports = { readGraphFacts };
