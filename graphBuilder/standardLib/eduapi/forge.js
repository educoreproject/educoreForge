'use strict';

const standardFacts = require('./standardFacts.json');
const openapiProfile = require('./openapiProfile.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
		pluginLib.families.openapi.makeForge({ standardFacts, openapiProfile });

module.exports = moduleFunction({ moduleName });
