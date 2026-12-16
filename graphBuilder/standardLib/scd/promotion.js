'use strict';

const standardFacts = require('./standardFacts.json');
const tableProfile = require('./tableProfile.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
		pluginLib.families.scdTables.makePromotion({ standardFacts, tableProfile });

module.exports = moduleFunction({ moduleName });
