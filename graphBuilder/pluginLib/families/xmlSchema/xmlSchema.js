'use strict';

// Standards published as a folder of XML Schema files.

const makeForge = require('./makeForge');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => ({
		makeForge: makeForge({ pluginLib }),
	});

module.exports = moduleFunction({ moduleName });
