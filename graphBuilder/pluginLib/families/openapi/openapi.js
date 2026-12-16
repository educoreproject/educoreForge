'use strict';

const makeForge = require('./makeForge');
const makePromotion = require('./makePromotion');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => ({
		makeForge: makeForge({ pluginLib }),
		makePromotion: makePromotion({ pluginLib }),
	});

module.exports = moduleFunction({ moduleName });
