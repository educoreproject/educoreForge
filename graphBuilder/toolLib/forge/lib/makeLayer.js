'use strict';

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const checkSnapshot = require('../../../frameworkLib/checkSnapshot');
const { writeBlockText } = require('../../../frameworkLib/validators/lib/blockText/blockText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const rootRole = 'DmeLayerRoot';
const layerLabelList = ['ForgedNode', 'StandardLayer'];
const factByLocationLine = {
	sourceUrl: 'upstreamUrl',
	sourceCommit: 'upstreamCommit',
	sourceLicence: 'licence',
	publishedVersionEvidence: 'publishedVersionEvidence',
};

// --------------------------------------------------
// WHAT THE PLUGIN IS GIVEN

const makeLayerIdentity = ({ standardFacts, layer }) => {
	const { layerKey, layerVersion } = layer;
	const layerRootStableId = `${standardFacts.layerNamespace}${layerKey}/${layerVersion.replace(/\./g, '_')}/`;
	return {
		standardSource: standardFacts.standardSource,
		layerKey,
		layerVersion,
		layerRootStableId,
		stableIdFor: ({ kind, naturalName }) => `${layerRootStableId}${kind}/${encodeURIComponent(naturalName)}`,
	};
};

const readLocation = ({ sourceLocation }) => {
	const missingName = Object.values(factByLocationLine).find((lineName) => !sourceLocation[lineName]);
	return {
		problem: missingName ? `its standardSourceLocation has no ${missingName}` : '',
		locationProperties: Object.fromEntries(Object.entries(factByLocationLine).map(([propertyName, lineName]) => [propertyName, sourceLocation[lineName]])),
	};
};

// --------------------------------------------------
// THE BLOCK

const makeLayerBlock = ({ standardFacts, rootStableId, baseBlock, layer, layerIdentity, checksumByPath, locationProperties, built }) => {
	const { standardSource, standardKey, stableUriPropertyName } = standardFacts;
	const { layerKey, layerVersion, layerLabel, displayName, sourceFileList, defaultSnapshot } = layer;
	const { layerRootStableId } = layerIdentity;

	const stampNode = ({ stableId, role, labels, propertyByName }) => ({
		stableId,
		sourceName: standardSource,
		role,
		labels: [...new Set([...layerLabelList, layerLabel, ...labels])].sort(),
		propertyByName: { ...propertyByName, layerKey, layerVersion, [stableUriPropertyName]: stableId },
	});

	const rootNode = stampNode({
		stableId: layerRootStableId,
		role: rootRole,
		labels: [`${layerLabel}Root`],
		propertyByName: {
			name: displayName,
			description: `${displayName}, layer '${layerKey}' version ${layerVersion} of ${standardSource}: a separately published companion of the standard, carried beside it and never written onto it.`,
			...locationProperties,
			sourceFiles: sourceFileList,
			sourceFileChecksumText: JSON.stringify(Object.fromEntries(sourceFileList.map((fileName) => [fileName, checksumByPath[fileName]]))),
			snapshotKey: defaultSnapshot,
			...built.rootPropertyByName,
		},
	});
	const rootEdge = {
		edgeType: 'HAS_LAYER',
		fromStableId: rootStableId,
		toStableId: layerRootStableId,
		propertyByName: { provenanceTier: 'structural' },
	};

	const { block } = writeBlockText({
		header: {
			kind: 'header',
			blockType: 'layer',
			serializerVersion: '2',
			standardKey,
			version: baseBlock.header.version,
			layerKey,
			layerVersion,
			stableUriPropertyName,
			resolutionKey: stableUriPropertyName,
		},
		nodeList: [rootNode, ...built.nodeList.map(stampNode)],
		edgeList: [rootEdge, ...built.edgeList].map((edge) => ({ ...edge, fromSourceName: standardSource, toSourceName: standardSource })),
		requiredSchemaBlockRefIdList: [baseBlock.schemaBlockRefId],
	});
	return block;
};

// --------------------------------------------------
// MAKE ONE LAYER

// Makes the block of one layer: nodes beside a base block, which it reads and never changes.
const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin }) =>
	({ standardFacts, snapshotPath, rootStableId, baseBlock, baseIndex, layer }, callback) => {
		const { layerKey, sourceFileList, defaultSnapshot } = layer;
		const layerSnapshotPath = path.join(snapshotPath, '..', '..', 'layers', layerKey, 'sourceFiles', defaultSnapshot);
		const layerIdentity = makeLayerIdentity({ standardFacts, layer });
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			next(standardFacts.layerNamespace ? '' : 'standardFacts has no layerNamespace', args);
		});

		taskList.push((args, next) => {
			const [sourceFileName, ...otherFileList] = sourceFileList;
			const layerFiles = { sourceFileName, extraSourceFileList: otherFileList.map((relativePath) => ({ relativePath })) };
			checkSnapshot({ standardFacts: layerFiles, snapshotPath: layerSnapshotPath }, (err, checked) => next(err, { ...args, ...checked }));
		});

		taskList.push((args, next) => {
			const { problem, locationProperties } = readLocation(args);
			next(problem, { ...args, locationProperties });
		});

		taskList.push((args, next) => {
			const sourcePathByName = Object.fromEntries(sourceFileList.map((fileName) => [fileName, path.join(layerSnapshotPath, fileName)]));
			const request = { layerKey, sourcePathByName, baseIndex, layerIdentity };
			const localCallback = (err, built) => next(err, { ...args, built });
			callPlugin({ pluginKind: 'forge', pluginName: standardFacts.standardKey, methodName: 'buildLayer', request }, localCallback);
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(`${moduleName}: ${layerKey}: ${err}`);
				return;
			}
			const layerBlock = makeLayerBlock({ standardFacts, rootStableId, baseBlock, layer, layerIdentity, ...args });
			callback('', { layerBlock, warningList: args.warningList });
		});
	};

module.exports = moduleFunction({ moduleName });
