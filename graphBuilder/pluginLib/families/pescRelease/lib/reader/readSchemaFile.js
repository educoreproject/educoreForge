'use strict';

// One schema file, from its bytes to what it says.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { isUtf8 } = require('buffer');

const { parseXmlTree } = require('../../../../readers/lib/parseXmlTree');
const { findUnknownConstructs } = require('./findUnknownConstructs');
const { describeSchema } = require('./describeSchema');

const shownFaultCount = 10;

const describeSchemaText = ({ fileBytes }) => {
	if (!isUtf8(fileBytes)) {
		return { err: 'not UTF-8' };
	}
	const { err, ...tree } = parseXmlTree({ xmlText: fileBytes.toString('utf8') });
	if (err) {
		return { err };
	}
	const faultList = findUnknownConstructs(tree);
	if (faultList.length) {
		return { err: `${faultList.length} faults\n${faultList.slice(0, shownFaultCount).join('\n')}` };
	}
	return describeSchema(tree);
};

const readSchemaFile = ({ filePath }, callback) => {
	fs.readFile(filePath, (readError, fileBytes) => {
		if (readError) {
			callback(readError.message);
			return;
		}
		const fileName = path.basename(filePath);
		const { err, schema } = describeSchemaText({ fileBytes });
		if (err) {
			callback(`${fileName}: ${err}`);
			return;
		}
		const sha256 = crypto.createHash('sha256').update(fileBytes).digest('hex');
		callback('', { fileName, sha256, byteCount: fileBytes.length, ...schema });
	});
};

module.exports = { readSchemaFile };
