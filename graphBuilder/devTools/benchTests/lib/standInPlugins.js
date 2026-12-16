'use strict';

// Stands in for the plugin caller and pluginLib until they are here.

const path = require('path');
const vocabulary = require('../../../pluginLib/vocabulary/vocabulary.json');

const standInPluginLib = {
	vocabulary: { ...vocabulary, rootEdgeTypeFor: ({ role }) => vocabulary.rootEdgeTypeByRole[role] },
	completeForge: ({ standardFacts, ...methods }) => ({
		describeStandard: (request, callback) => callback('', standardFacts),
		describeHub: (request, callback) => callback('', { hubFacts: null }),
		listLayers: (request, callback) => callback('', { layerList: [] }),
		...methods,
	}),
	families: {},
};
standInPluginLib.families.openapi = require('../../../pluginLib/families/openapi/openapi')({ pluginLib: standInPluginLib });

const callPlugin = ({ pluginKind, pluginName, methodName, request }, callback) => {
	const pluginPath = path.join(__dirname, '..', '..', '..', 'standardLib', pluginName, `${pluginKind}.js`);
	require(pluginPath)({ pluginLib: standInPluginLib })[methodName](request, callback);
};

module.exports = { callPlugin };
