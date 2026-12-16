'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const readXml = require('../readXml');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'readXml-')), 'sample.xml');

fs.writeFileSync(filePath, '<a>\n\t<b one="1">two</b>\n</a>');
readXml({ filePath }, (err, result) => {
	const { tag, attributes, text, line } = result.root.children[0];
	checkEqual('a tree', [err, result.root.tag, tag, { ...attributes }, text, line], ['', 'a', 'b', { one: '1' }, 'two', 2]);

	fs.writeFileSync(filePath, '<a>\n<b>\n</a>');
	readXml({ filePath }, (damagedError, damagedResult) => {
		checkIncludes('the damaged file and the line are named', damagedError, 'sample.xml: line 3: ');
		checkEqual('no result', damagedResult, undefined);

		fs.rmSync(path.dirname(filePath), { recursive: true });
		readXml({ filePath }, (missingError) => {
			checkIncludes('the missing file is named', missingError, 'sample.xml');
			finish();
		});
	});
});
