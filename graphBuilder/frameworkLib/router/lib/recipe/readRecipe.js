'use strict';

// Reads a recipe file, and takes the hash of its bytes, which the manifest keeps.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const JSON5 = require('json5');

const { tryToRun } = require('../../../pluginCaller/lib/callMethod');
const { validate } = require('../../../validators/recipe/recipe');

const { knownNames } = require('../command/fitCommand');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// WHAT A PERSON CAN DO ABOUT IT

const explainReadError = ({ readErr, recipePath }) => {
	if (readErr.code === 'EISDIR') {
		return 'this is a folder, and a recipe file is needed';
	}
	if (readErr.code !== 'ENOENT') {
		return readErr.message;
	}
	const isSwitchName = knownNames.switchNameList.includes(recipePath);
	return `there is no such recipe file${isSwitchName ? `. A command begins with a hyphen: -${recipePath}` : ''}`;
};

const explainParseError = (thrownText) => {
	const [, lineText, columnText] = thrownText.match(/ at (\d+):(\d+)/) || [];
	return lineText
		? `it isn't JSON at line ${lineText}, column ${columnText}. Is a comma or a quotation mark missing there or just before?`
		: thrownText;
};

// readRecipe({ recipePath }, callback) -> { recipe, recipeHash, recipeFileName }
const readRecipe = ({ recipePath }, callback) => {
	const doing = `${moduleName}: reading ${recipePath}`;
	fs.readFile(recipePath, (readErr, recipeBytes) => {
		if (readErr) {
			callback(`${doing}: ${explainReadError({ readErr, recipePath })}`);
			return;
		}
		if (recipeBytes.toString('utf8').trim() === '') {
			callback(`${doing}: the file is empty`);
			return;
		}
		const { thrownText, result: recipe } = tryToRun(() => JSON5.parse(recipeBytes.toString('utf8')));
		if (thrownText) {
			callback(`${doing}: ${explainParseError(thrownText)}`);
			return;
		}
		validate({ recipe }, (err, { problemList }) => {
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
	});
};

module.exports = { readRecipe };
