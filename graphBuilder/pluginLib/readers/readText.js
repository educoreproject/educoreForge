'use strict';

// Reads a UTF-8 file. A byte that isn't valid UTF-8 is an error, never a replacement character.

const fs = require('fs');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const decodeText = (fileBuffer) => {
	try {
		return { err: '', text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fileBuffer) };
	} catch (decodeError) {
		return { err: 'not valid UTF-8' };
	}
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ filePath }, callback) => {
		fs.readFile(filePath, (readError, fileBuffer) => {
			if (readError) {
				callback(`${moduleName}: ${readError.message}`);
				return;
			}
			const { err, text } = decodeText(fileBuffer);
			if (err) {
				callback(`${moduleName}: ${filePath} is ${err}`);
				return;
			}
			callback('', { text });
		});
	};

module.exports = moduleFunction({ moduleName });
