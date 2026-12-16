'use strict';

// The names of a release's schema files. The folders below it hold other things: the donors are in one.

const fs = require('fs');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const listSchemaFiles = ({ sourcePath }, callback) => {
	fs.readdir(sourcePath, (readError, fileNameList) => {
		if (readError) {
			callback(`${moduleName}: ${readError.message}`);
			return;
		}
		const schemaFileNameList = fileNameList.filter((fileName) => fileName.endsWith('.xsd')).sort();
		callback(schemaFileNameList.length === 0 ? `${moduleName}: no .xsd file in ${sourcePath}` : '', { schemaFileNameList });
	});
};

module.exports = { listSchemaFiles };
