'use strict';

// Reads an XML file: { root }, with each node as { tag, attributes, children, commentList, text, line }

const readText = require('./readText');
const { parseXmlTree } = require('../families/pescRelease/lib/reader/parseXmlTree');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ filePath }, callback) => {
		readText({ filePath }, (readError, result) => {
			if (readError) {
				callback(`${moduleName}: ${readError}`);
				return;
			}
			const { err, root } = parseXmlTree({ xmlText: result.text });
			if (err) {
				callback(`${moduleName}: ${filePath}: ${err}`);
				return;
			}
			callback('', { root });
		});
	};

module.exports = moduleFunction({ moduleName });
