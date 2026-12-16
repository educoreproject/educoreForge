'use strict';

const makeBridge = require('./makeBridge');
const makeForge = require('./makeForge');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => ({
		makeBridge: makeBridge({ pluginLib }),
		makeForge: makeForge({ pluginLib }),
	});

module.exports = moduleFunction({ moduleName });
