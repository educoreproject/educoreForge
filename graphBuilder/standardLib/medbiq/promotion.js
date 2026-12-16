'use strict';

const standardFacts = require('./standardFacts.json');
const xmlSchemaProfile = require('./xmlSchemaProfile.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
		pluginLib.families.xmlSchema.makePromotion({ standardFacts, xmlSchemaProfile });

module.exports = moduleFunction({ moduleName });
