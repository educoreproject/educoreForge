'use strict';

// Reads a JSON file: { document }. A name that stands twice in one object is an error.

const readText = require('./readText');
const { parseJson } = require('./lib/parseJson');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ filePath }, callback) => {
		readText({ filePath }, (readError, result) => {
			if (readError) {
				callback(`${moduleName}: ${readError}`);
				return;
			}
			const { err, document } = parseJson({ jsonText: result.text });
			if (err) {
				callback(`${moduleName}: ${filePath}: ${err}`);
				return;
			}
			callback('', { document });
		});
	};

module.exports = moduleFunction({ moduleName });
