'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { makeRoot } = require('./makeRoot');
const { makeGraphKit } = require('./graphKit');
const { faultText } = require('../../../frameworkLib/faultText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin }) =>
	({ standardKey, standardFacts, parsed, versionFacts }, callback) => {
		const taskList = new taskListPlus();

		const callForge = ({ methodName, request }, resultCallback) => {
			callPlugin({ pluginKind: 'forge', pluginName: standardKey, methodName, request }, resultCallback);
		};

		// --------------------------------------------------
		// MAKE THE ROOT

		taskList.push((args, next) => {
			callForge({ methodName: 'describeRoot', request: { parsed, versionFacts } }, (err, describedRoot) => {
				if (err) {
					next(err);
					return;
				}
				next('', { ...args, rootNode: makeRoot({ standardFacts, versionFacts, describedRoot }) });
			});
		});

		// --------------------------------------------------
		// HAVE THE PLUGIN BUILD THE REST

		taskList.push((args, next) => {
			const { graphKit, finishGraph } = makeGraphKit({ standardFacts, rootNode: args.rootNode });

			callForge({ methodName: 'buildGraph', request: { parsed, versionFacts, graphKit } }, (err, built) => {
				const { nodeList, edgeList, faultList, looseEndList } = finishGraph();
				// When the plugin stopped early, an edge may end at a node it never reached. That is no fault.
				const isLooseEndAFault = !err && faultList.length === 0;
				const kitFaults = faultText({ faultList: isLooseEndAFault ? looseEndList : faultList });
				next([err, kitFaults].filter(Boolean).join('\n'), { ...args, nodeList, edgeList, built });
			});
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(`${moduleName}: ${standardKey}: ${err}`);
				return;
			}
			const { stats = {}, reports = {}, sequenceGroups = {} } = args.built;
			callback('', {
				rootStableId: args.rootNode.stableId,
				nodeList: args.nodeList,
				edgeList: args.edgeList,
				sequenceGroups,
				stats,
				pluginReports: reports,
			});
		});
	};

module.exports = moduleFunction({ moduleName });
