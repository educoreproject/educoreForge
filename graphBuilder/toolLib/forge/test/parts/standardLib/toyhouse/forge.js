'use strict';

// A made-up standard for the test of the whole tool. Its source is a list of nodes and a list of edges,
// so a test can have anything made, right or wrong.

const standardFacts = require('./standardFacts.json');

const notes = {
	layerKey: 'notes',
	displayName: 'Notes on the Toy House',
	layerVersion: '1.2',
	layerLabel: 'ToyNotesLayer',
	defaultSnapshot: '01',
	sourceFileList: ['notes.json'],
	roleList: ['DmeConcept'],
	edgeTypeList: ['DECLARES_CONCEPT', 'HAS_PRIMARY_CONCEPT'],
};

const makeForge = ({ pluginLib }) => {
	const { completeForge, readJson } = pluginLib;

	const readSource = ({ sourcePath }, callback) => {
		readJson({ filePath: sourcePath }, (err, { document } = {}) => callback(err, { parsed: document }));
	};

	const describeSource = ({ parsed }, callback) => {
		callback('', { selfDescribedVersion: parsed.version, sourceFormat: 'json', sourceFiles: ['house.json'], sourceUrl: null });
	};

	const buildGraph = ({ parsed, graphKit }, callback) => {
		parsed.nodeList.forEach(graphKit.makeNode);
		parsed.edgeList.forEach(graphKit.addEdge);
		callback('', { stats: { nodeCount: parsed.nodeList.length } });
	};

	// One concept, for every class of the base block
	const buildLayer = ({ sourcePathByName, baseIndex, layerIdentity }, callback) => {
		readJson({ filePath: sourcePathByName['notes.json'] }, (err, { document: conceptName } = {}) => {
			if (err) {
				callback(err);
				return;
			}
			const stableId = layerIdentity.stableIdFor({ kind: 'concept', naturalName: conceptName });
			const makeEdge = (edgeType, fromStableId) => ({ edgeType, fromStableId, toStableId: stableId, propertyByName: { provenanceTier: 'structural' } });
			callback('', {
				nodeList: [{ stableId, role: 'DmeConcept', labels: ['ToyConcept'], propertyByName: { name: conceptName } }],
				edgeList: [
					makeEdge('DECLARES_CONCEPT', layerIdentity.layerRootStableId),
					...baseIndex
						.nodeListOfRole({ role: 'DmeClass' })
						.filter((classNode) => baseIndex.targetStableIdListOf({ edgeType: 'HAS_PROPERTY', fromStableId: classNode.stableId }).length > 0)
						.map((classNode) => makeEdge('HAS_PRIMARY_CONCEPT', classNode.stableId)),
				],
				rootPropertyByName: { conceptCount: 1 },
				layerReport: {},
			});
		});
	};

	return completeForge({
		standardFacts,
		readSource,
		describeSource,
		describeRoot: (request, callback) => callback('', { description: 'A house, for a test' }),
		buildGraph,
		listLayers: (request, callback) => callback('', { layerList: [notes] }),
		buildLayer,
	});
};

module.exports = makeForge;
