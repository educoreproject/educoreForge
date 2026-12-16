'use strict';

// The promotion plugin of one PESC release. releaseProfile has the labelPrefix, by which it knows the
// release's nodes.

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../../frameworkLib/runAtMost');
const { listSchemaFiles } = require('./lib/reader/listSchemaFiles');
const { readSchemaStatements } = require('./lib/promotion/readSchemaStatements');
const makeRebuildFromGraph = require('./lib/promotion/rebuildFromGraph');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;
const shownFaultCount = 10;

const describeFaults = ({ faultList, where }) =>
	faultList.length > 0
		? `${moduleName}: ${where} has ${faultList.length} faults\n${faultList.slice(0, shownFaultCount).join('\n')}`
		: '';

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, releaseProfile }) => {
		const rebuildFromGraph = makeRebuildFromGraph({
			labelPrefix: releaseProfile.labelPrefix,
			stableUriPropertyName: standardFacts.stableUriPropertyName,
		});

		// Both sides' files come here: [{ fileName, text }].
		const collectStatements = ({ fileList }) => {
			const statementByKey = new Map();
			const readList = fileList.map(({ fileName, text }) => readSchemaStatements({ fileName, xmlText: text }));
			const repeatList = readList
				.flatMap(({ statementList }) => statementList)
				.map(({ statementKey, statement }) => pluginLib.addStatement({ statementByKey, statementKey, statement }));
			return { statementByKey, faultList: [...readList.map(({ err }) => err), ...repeatList].filter((fault) => fault) };
		};

		// --------------------------------------------------
		// THE PUBLISHER'S FILES

		const readSourceStatements = ({ sourceFolder }, callback) => {
			const taskList = new taskListPlus();

			taskList.push((args, next) => {
				listSchemaFiles({ sourcePath: sourceFolder }, (err, result) => {
					next(err ? `${moduleName}: ${err}` : '', { ...args, ...result });
				});
			});

			taskList.push((args, next) => {
				const readFile = ({ fileName }, callback) => {
					pluginLib.readText({ filePath: path.join(sourceFolder, fileName) }, (err, result) => {
						callback(err, err ? undefined : { fileName, text: result.text });
					});
				};
				const itemList = args.schemaFileNameList.map((fileName) => ({ fileName }));
				runAtMost({ limit: openFileLimit, itemList, worker: readFile }, (err, fileList) => {
					next(err ? `${moduleName}: ${err}` : '', { ...args, fileList });
				});
			});

			pipeRunner(taskList.getList(), {}, (err, args) => {
				if (err) {
					callback(err);
					return;
				}
				const { statementByKey, faultList } = collectStatements(args);
				callback(describeFaults({ faultList, where: 'the source' }), { statementByKey });
			});
		};

		// --------------------------------------------------
		// THOSE WRITTEN FROM THE GRAPH

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { faultList: graphFaultList, rebuiltFileList, unreadList } = rebuildFromGraph({ nodeList, edgeList });
			if (graphFaultList.length > 0) {
				callback(describeFaults({ faultList: graphFaultList, where: 'the graph' }));
				return;
			}
			const { statementByKey: allStatementByKey, faultList } = collectStatements({ fileList: rebuiltFileList });
			// the white space and XML declarations of these files are the program's own
			const statementByKey = new Map([...allStatementByKey].filter(([, { omittedKind }]) => !omittedKind));
			const repeatList = unreadList
				.map((unreadText) => pluginLib.addStatement({ statementByKey, statementKey: `unread|${unreadText}`, statement: {} }))
				.filter((fault) => fault);
			callback(describeFaults({ faultList: [...faultList, ...repeatList], where: 'the graph' }), { statementByKey, rebuiltFileList });
		};

		return pluginLib.completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
