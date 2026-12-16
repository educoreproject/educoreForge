'use strict';

// The eight PESC releases: XML Schema files, with a manifest entry that says which files make a release.

const makeBridge = require('./makeBridge');
const makeForge = require('./makeForge');
const makePromotion = require('./makePromotion');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => ({
		makeBridge: makeBridge({ pluginLib }),
		makeForge: makeForge({ pluginLib }),
		makePromotion: makePromotion({ pluginLib }),
	});

module.exports = moduleFunction({ moduleName });
