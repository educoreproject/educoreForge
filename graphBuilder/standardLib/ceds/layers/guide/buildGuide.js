'use strict';

// Builds the guide layer: the conceptual model in Appendix A of the CEDS Ontology Guide. Its tables were
// taken out of the PDF by hand and program, so the files read here are the tables, not the PDF.

const { faultText } = require('../../../../frameworkLib/faultText');
const { runAtMost } = require('../../../../frameworkLib/runAtMost');
const { layerVersion } = require('./layerFacts.json');
const { tableList, layerUsageTips } = require('./guideTables.json');
const readTable = require('./lib/readTable');
const makeGuideGraph = require('./lib/makeGuideGraph');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 3;

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ sourcePathByName, baseIndex, layerIdentity }, callback) => {
		const finish = ({ faultList, result }) => {
			callback(faultList.length > 0 ? `${moduleName}: ${faultText({ faultList })}` : '', result);
		};

		const itemList = tableList.map(({ fileName }) => ({ filePath: sourcePathByName[fileName] }));
		runAtMost({ limit: openFileLimit, itemList, worker: pluginLib.readText }, (err, textList) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const readList = tableList.map((table, index) => ({ table, ...readTable({ table, text: textList[index].text }) }));
			const readFaultList = readList.flatMap(({ faultList }) => faultList);
			if (readFaultList.length > 0) {
				finish({ faultList: readFaultList });
				return;
			}
			const rowListByTableName = Object.fromEntries(readList.map(({ table, rowList }) => [table.tableName, rowList]));
			const { nodeList, edgeList, faultList } = makeGuideGraph({
				rowListByTableName,
				baseIndex,
				layerIdentity,
				guideVersion: layerVersion,
			});
			const rootPropertyByName = {
				guideVersion: layerVersion,
				layerUsageTips,
				conceptCount: rowListByTableName.concept.length,
				classConceptRowCount: rowListByTableName.class.length,
				eventDatePropertyCount: rowListByTableName.dateProperty.length,
			};
			finish({ faultList, result: { nodeList, edgeList, rootPropertyByName, layerReport: {} } });
		});
	};

module.exports = moduleFunction({ moduleName });
