'use strict';

// SEDM, the special education data model: a sheet of elements, and the structures that its working
// group describes around them.

const standardFacts = require('./standardFacts.json');
const sourceProfile = require('./sourceProfile.json');
const structuresProfile = require('./structuresProfile.json');
const makeReadSource = require('./lib/readSource');
const { findElements } = require('./lib/graph/findElements');
const { findStructures } = require('./lib/graph/findStructures');
const { makeDeclaredOptionSets } = require('./lib/graph/makeDeclaredOptionSets');
const { makeElementNodes } = require('./lib/graph/makeElementNodes');
const { makeStructureNodes } = require('./lib/graph/makeStructureNodes');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownFaultCount = 10;

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { vocabulary } = pluginLib;

		// These are working documents, with no version and no address.
		const describeSource = (request, callback) => {
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: 'csv+json',
				sourceFiles: [sourceProfile.elementFileName, sourceProfile.structuresFileName],
				sourceUrl: null,
			});
		};

		const describeRoot = (request, callback) => callback('', {});

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { elementRowList, structures } = parsed;
			const { elementList, faultList: elementFaultList } = findElements({ elementRowList, sourceProfile });
			const { itemList, faultList: structureFaultList } = findStructures({ structures, structuresProfile });

			makeStructureNodes({ itemList, graphKit, vocabulary });
			makeElementNodes({ elementList, graphKit, vocabulary });
			const optionSetFaultList = makeDeclaredOptionSets({
				optionSetByName: structures[structuresProfile.optionSetSectionName],
				elementList,
				graphKit,
				vocabulary,
			});

			const faultList = [...elementFaultList, ...structureFaultList, ...optionSetFaultList];
			if (faultList.length > 0) {
				const shownList = faultList.slice(0, shownFaultCount);
				callback(`${moduleName}: ${faultList.length} faults in the source:\n${shownList.join('\n')}`);
				return;
			}
			callback('', {});
		};

		return pluginLib.completeForge({
			standardFacts,
			readSource: makeReadSource({ pluginLib, sourceProfile }),
			describeSource,
			describeRoot,
			buildGraph,
		});
	};

module.exports = moduleFunction({ moduleName });
