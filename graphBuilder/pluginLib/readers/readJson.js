'use strict';

// Reads a JSON file: { document }

const readText = require('./readText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const parseJson = (jsonText) => {
	try {
		return { err: '', document: JSON.parse(jsonText) };
	} catch (parseError) {
		return { err: parseError.message };
	}
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ filePath }, callback) => {
		readText({ filePath }, (readError, result) => {
			if (readError) {
				callback(`${moduleName}: ${readError}`);
				return;
			}
			const { err, document } = parseJson(result.text);
			if (err) {
				callback(`${moduleName}: ${filePath}: ${err}`);
				return;
			}
			callback('', { document });
		});
	};

module.exports = moduleFunction({ moduleName });
