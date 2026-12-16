'use strict';

// The two layers, for forge.js: what there is, and who builds it.

const guideFacts = require('./guide/layerFacts.json');
const textRepairFacts = require('./textRepair/layerFacts.json');
const makeBuildGuide = require('./guide/buildGuide');
const makeBuildTextRepair = require('./textRepair/buildTextRepair');

const makeLayers = ({ pluginLib }) => {
	const buildByLayerKey = {
		[guideFacts.layerKey]: makeBuildGuide({ pluginLib }),
		[textRepairFacts.layerKey]: makeBuildTextRepair({ pluginLib }),
	};

	const listLayers = (request, callback) => {
		callback('', { layerList: [guideFacts, textRepairFacts] });
	};

	const buildLayer = (request, callback) => {
		buildByLayerKey[request.layerKey](request, callback);
	};

	return { listLayers, buildLayer };
};

module.exports = makeLayers;
