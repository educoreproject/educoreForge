'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const readJson = require('../readJson');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'readJson-')), 'sample.json');

fs.writeFileSync(filePath, '{ "a": [1, null] }');
readJson({ filePath }, (err, result) => {
	checkEqual('a document', [err, result], ['', { document: { a: [1, null] } }]);

	fs.writeFileSync(filePath, '{ "a": ');
	readJson({ filePath }, (damagedError, damagedResult) => {
		checkIncludes('the damaged file is named', damagedError, 'sample.json: Unexpected end');
		checkEqual('no result', damagedResult, undefined);

		fs.writeFileSync(filePath, '{ "a": 1, "a": 2 }');
		readJson({ filePath }, (repeatedError) => {
			checkIncludes('a name twice', repeatedError, 'sample.json: line 1: the name "a" stands twice');
			fs.rmSync(path.dirname(filePath), { recursive: true });
			finish();
		});
	});
});
