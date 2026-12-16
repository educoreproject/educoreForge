'use strict';

// One record for each word the graph uses: those every graph has, from a data file, and those its hubs add.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { makeRecord, makeRecordEdge, refOfStableId } = require('./recordShapes');
const { rootNode, termList } = require('../schemaView.terms.json');
const { slotList, termReference } = require('./hubTerms.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const rootStableId = 'schemaView:root';

const hubCypher = `
	MATCH (hub:HubDefinition)
	OPTIONAL MATCH (root:DmeStandardRoot {_source: hub._source})
	RETURN hub.hubName AS hubName, hub.slotProfile AS slotProfile, min(root.standardKey) AS standardKey
	ORDER BY hubName`;

// --------------------------------------------------
// WHAT THE HUBS ADD

const readTiers = (slotProfile) => new Set(JSON.parse(slotProfile).fieldList.flatMap(({ tierList }) => tierList));

const hasTiers = ({ tiers, needsTierList }) => needsTierList.every((tierName) => tiers.has(tierName));

// hubList: { hubName, slotProfile, descriptionBySlot }
const makeHubTerms = ({ hubList }) => {
	const readyHubList = hubList.map((hub) => ({ ...hub, tiers: readTiers(hub.slotProfile) }));

	const slotTermList = readyHubList.flatMap(({ hubName, tiers, descriptionBySlot }) =>
		slotList
			.filter(({ needsTierList }) => hasTiers({ tiers, needsTierList }))
			.map(({ slotName, description }) => ({
				kind: 'edgeType',
				value: `HAS_${hubName}_${slotName}`,
				description: descriptionBySlot[slotName] || description.replaceAll('${HUB}', hubName),
			})),
	);

	const { needsTierList, ...referenceTerm } = termReference;
	const hasReference = readyHubList.some(({ tiers }) => hasTiers({ tiers, needsTierList }));
	return hasReference ? [...slotTermList, { kind: 'edgeType', ...referenceTerm }] : slotTermList;
};

// --------------------------------------------------
// THE RECORDS

const makeSchemaView = ({ hubList }) => {
	const makeTerm = ({ kind, value, ...otherFields }) =>
		makeRecord({
			label: 'SchemaView',
			stableId: `schemaView:${kind}:${value}`,
			propertyByName: { kind, value, name: value, ...otherFields },
		});
	const nodeList = [...termList, ...makeHubTerms({ hubList })].map(makeTerm);
	const edgeList = nodeList.map(({ recordRef }) =>
		makeRecordEdge({ edgeType: 'HAS_SCHEMA_TERM', fromRef: refOfStableId(rootStableId), toRef: recordRef }),
	);
	const root = makeRecord({ label: 'SchemaView', stableId: rootStableId, propertyByName: rootNode });
	return { nodeList: [root, ...nodeList], edgeList };
};

const schemaView = ({ graphHandle, callPlugin }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		graphHandle.runQuery({ cypher: hubCypher, readOnly: true }, (err, result) => {
			next(err, err ? undefined : { rowList: result.rowList, hubList: [] });
		});
	});

	// the hub's own sentences are in its plugin
	taskList.push((args, next) => {
		const hubTaskList = new taskListPlus();
		args.rowList.forEach(({ hubName, slotProfile, standardKey }) => {
			hubTaskList.push((hubArgs, hubNext) => {
				callPlugin({ pluginKind: 'forge', pluginName: standardKey, methodName: 'describeHub' }, (err, result) => {
					if (err) {
						hubNext(err);
						return;
					}
					const descriptionBySlot = (result.hubFacts && result.hubFacts.edgeDefinitionBySlot) || {};
					const hub = { hubName, slotProfile, descriptionBySlot };
					hubNext('', { ...hubArgs, hubList: [...hubArgs.hubList, hub] });
				});
			});
		});
		pipeRunner(hubTaskList.getList(), args, next);
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		callback('', makeSchemaView({ hubList: args.hubList }));
	});
};

module.exports = { schemaView, makeSchemaView };
