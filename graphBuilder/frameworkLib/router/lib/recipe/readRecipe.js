'use strict';

// Reads a recipe file, and takes the hash of its bytes, which the manifest keeps.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const JSON5 = require('json5');

const { tryToRun } = require('../../../pluginCaller/lib/callMethod');
const { checkFields } = require('../../../validators/lib/checkFields');
const { fieldList } = require('../../../validators/recipe/recipe.specification.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// readRecipe({ recipePath }, callback) -> { recipe, recipeHash, recipeFileName }
const readRecipe = ({ recipePath }, callback) => {
	const doing = `${moduleName}: reading ${recipePath}`;
	fs.readFile(recipePath, (readErr, recipeBytes) => {
		if (readErr) {
			callback(`${doing}: ${readErr.message}`);
			return;
		}
		const { thrownText, result: recipe } = tryToRun(() => JSON5.parse(recipeBytes.toString('utf8')));
		if (thrownText) {
			callback(`${doing}: ${thrownText}`);
			return;
		}
		const problemList = checkFields({ fieldList, value: recipe });
		if (problemList.length > 0) {
			callback(`${doing}: ${problemList.map(({ message }) => message).join('; ')}`);
			return;
		}
		callback('', {
			recipe,
			recipeHash: crypto.createHash('sha256').update(recipeBytes).digest('hex'),
			recipeFileName: path.basename(recipePath),
		});
	});
};

module.exports = { readRecipe };
