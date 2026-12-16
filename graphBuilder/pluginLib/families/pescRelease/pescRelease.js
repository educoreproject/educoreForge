'use strict';

// The eight PESC releases: XML Schema files, with a manifest entry that says which files make a release.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => ({});

module.exports = moduleFunction({ moduleName });
