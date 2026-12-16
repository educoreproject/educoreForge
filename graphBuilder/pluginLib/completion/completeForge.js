'use strict';

// Gives a forge the methods it didn't write, where an empty answer is a right one: no hub, no layers.
// A method that can't be empty stays missing, and pluginCaller names it when it loads the plugin.
//
//     completeForge({ standardFacts, readSource, describeSource, describeRoot, buildGraph })

const completeForge = ({ standardFacts, ...methods }) => ({
	...(standardFacts && { describeStandard: (request, callback) => callback('', standardFacts) }),
	describeHub: (request, callback) => callback('', { hubFacts: null }),
	listLayers: (request, callback) => callback('', { layerList: [] }),
	buildLayer: ({ layerKey }, callback) => callback(`this standard has no layer ${layerKey}`),
	...methods,
});

module.exports = completeForge;
