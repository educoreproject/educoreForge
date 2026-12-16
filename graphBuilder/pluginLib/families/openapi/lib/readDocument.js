'use strict';

const jsYaml = require('js-yaml');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// JSON_SCHEMA keeps YAML to the kinds of value JSON has: no dates, no custom tags.
const parserBySourceFormat = {
	json: (sourceText) => JSON.parse(sourceText),
	yaml: (sourceText) => jsYaml.load(sourceText, { schema: jsYaml.JSON_SCHEMA }),
};

const parseText = ({ sourceText, sourceFormat }) => {
	try {
		return { err: '', document: parserBySourceFormat[sourceFormat](sourceText) };
	} catch (parseError) {
		return { err: parseError.message };
	}
};

const isOpenapiDocument = (document) =>
	Boolean(document && /^3\./.test(document.openapi) && document.info && document.components && document.components.schemas);

const moduleFunction =
	({ moduleName } = {}) =>
	({ readText }) =>
	({ sourcePath, sourceFormat }, callback) => {
		readText({ filePath: sourcePath }, (readError, result) => {
			if (readError) {
				callback(`${moduleName}: ${readError}`);
				return;
			}
			const { text: sourceText } = result;
			const { err, document } = parseText({ sourceText, sourceFormat });
			if (err) {
				callback(`${moduleName}: ${sourcePath} is not ${sourceFormat}: ${err}`);
				return;
			}
			if (!isOpenapiDocument(document)) {
				callback(`${moduleName}: ${sourcePath} is not an OpenAPI 3 document with info and components.schemas`);
				return;
			}
			callback('', { document });
		});
	};

module.exports = moduleFunction({ moduleName });
