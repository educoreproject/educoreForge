'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { compareStatements } = require('./compareStatements');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// Can the publisher's source be rebuilt from these nodes and edges? Each of the plugin's two readers gets its own side only.
// `pluginName` is a standard, or a layer of one.
const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin }) =>
	({ pluginName, sourceFolder, baseNodeList, nodeList, edgeList, endpointByStableId }, callback) => {
		const taskList = new taskListPlus();

		const addCall = ({ methodName, request, resultName }) => {
			taskList.push((args, next) => {
				callPlugin({ pluginKind: 'promotion', pluginName, methodName, request }, (err, result) => {
					next(err, { ...args, [resultName]: result });
				});
			});
		};

		addCall({ methodName: 'describeComparison', request: {}, resultName: 'comparison' });
		addCall({ methodName: 'readSourceStatements', request: { sourceFolder, baseNodeList }, resultName: 'source' });
		addCall({
			methodName: 'readGraphStatements',
			request: { nodeList, edgeList, endpointByStableId },
			resultName: 'graph',
		});

		pipeRunner(taskList.getList(), {}, (err, { comparison, source, graph } = {}) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const verdict = compareStatements({
				sourceStatementByKey: source.statementByKey,
				graphStatementByKey: graph.statementByKey,
			});
			callback('', {
				verdict: { ...verdict, comparison },
				graphStatementByKey: graph.statementByKey,
				rebuiltFileList: graph.rebuiltFileList,
			});
		});
	};

module.exports = moduleFunction({ moduleName });
