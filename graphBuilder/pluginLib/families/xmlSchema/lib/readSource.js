'use strict';

// The folder's schema files that the schema sets use: { schemaFileList }. See followSchemaSets.js.
// Every .xsd and .wsdl file is used or excluded in the profile. One that is neither is a fault.

const makeReadSchemaTexts = require('./readSchemaTexts');
const { describeFaults } = require('./describeFaults');
const { describeSchemaFile } = require('./describeSchemaFile');
const { followSchemaSets } = require('./followSchemaSets');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib, xmlSchemaProfile }) => {
		const readSchemaTexts = makeReadSchemaTexts({ pluginLib, xmlSchemaProfile });

		return ({ sourcePath }, callback) => {
			readSchemaTexts({ sourcePath }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const describedList = result.schemaTextList.map(({ filePath, xmlText }) => ({
					filePath,
					...describeSchemaFile({ xmlText }),
				}));
				const fileFaultText = describeFaults({
					faultList: describedList.flatMap(({ filePath, faultList }) => faultList.map((fault) => `${filePath} ${fault}`)),
				});
				if (fileFaultText) {
					callback(`${moduleName}: ${fileFaultText}`);
					return;
				}

				const schemaByPath = new Map(describedList.map(({ filePath, schema }) => [filePath, schema]));
				const { faultList, schemaFileList } = followSchemaSets({ schemaByPath, xmlSchemaProfile });
				const setFaultText = describeFaults({ faultList });
				callback(setFaultText && `${moduleName}: ${setFaultText}`, { parsed: { schemaFileList } });
			});
		};
	};

module.exports = moduleFunction({ moduleName });
