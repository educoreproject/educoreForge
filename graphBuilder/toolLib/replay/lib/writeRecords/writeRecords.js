'use strict';

// Makes the graph's records about itself, and writes each kind before the next is made: the later ones ask the
// graph about the earlier ones.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { schemaView } = require('./schemaView');
const { manifestRecipe } = require('./manifestRecipe');
const { standardDefinition } = require('./standardDefinition');
const { buildAttestation } = require('./buildAttestation');
const { usagePattern, verifyUsagePattern } = require('./usagePattern');
const { passport } = require('./passport');

const refsOf = ({ nodeList }) => nodeList.map(({ recordRef }) => recordRef);

// loaded is what loadBlocks gave
const writeRecords = ({ stores, callPlugin, graphAccess, settings }) => ({ graphHandle, manifest, loaded, vectorIndexNameList }, callback) => {
	const { rootList, headerByBlockId } = loaded;
	const taskList = new taskListPlus();

	const addKind = (kindName, make) => {
		taskList.push((args, next) => {
			make(args, (err, made) => {
				if (err) {
					next(err);
					return;
				}
				const { nodeList, edgeList } = made;
				graphAccess.writeRecords({ graphHandle, nodeList, edgeList }, (writeErr) => next(writeErr, { ...args, [kindName]: made }));
			});
		});
	};

	addKind('schemaView', (args, next) => schemaView({ graphHandle, callPlugin }, next));
	addKind('manifestRecipe', (args, next) => manifestRecipe({ stores, manifest, headerByBlockId }, next));
	addKind('standardDefinition', (args, next) => standardDefinition({ graphHandle, rootList }, next));
	addKind('buildAttestation', (args, next) => next('', buildAttestation({ loaded })));
	addKind('usagePattern', (args, next) => usagePattern({ graphHandle }, next));

	addKind('passport', (args, next) => {
		const recordRefListByEdgeType = {
			HAS_VIEW: refsOf(args.schemaView).slice(0, 1),
			DESCRIBES: refsOf(args.standardDefinition),
			ATTESTS: refsOf(args.buildAttestation),
			ADVISES: refsOf(args.usagePattern),
		};
		const { structuralVersion } = settings.graph;
		passport({ graphHandle, manifest, loaded, vectorIndexNameList, structuralVersion, recordRefListByEdgeType }, next);
	});

	addKind('finishedUsagePattern', (args, next) => verifyUsagePattern({ graphHandle }, next));

	pipeRunner(taskList.getList(), {}, (err) => callback(err));
};

module.exports = { writeRecords };
