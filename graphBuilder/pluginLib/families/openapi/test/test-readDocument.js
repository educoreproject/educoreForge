'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const readText = require('../../../readers/readText');
const readDocument = require('../lib/readDocument')({ readText });
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');

const sourceFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'readDocument-'));
process.on('exit', () => fs.rmSync(sourceFolder, { recursive: true, force: true }));

const document = { openapi: '3.0.0', info: { title: 'toy' }, components: { schemas: { Ant: { type: 'object' } } } };
const jsonText = JSON.stringify(document);
const yamlText = 'openapi: 3.0.0\ninfo:\n  title: toy\ncomponents:\n  schemas:\n    Ant:\n      type: object\n';
const notUtf8 = Buffer.from(jsonText);
notUtf8[notUtf8.indexOf('toy')] = 0xff;

const caseList = [
	{ what: 'json', sourceFormat: 'json', fileBody: jsonText },
	{ what: 'yaml', sourceFormat: 'yaml', fileBody: yamlText },
	{ what: 'json, a name twice', sourceFormat: 'json', fileBody: jsonText.replace('"Ant":', '"Ant":{},"Ant":'), fault: '"Ant" stands twice' },
	{ what: 'yaml, a name twice', sourceFormat: 'yaml', fileBody: `${yamlText}    Ant: {}\n`, fault: 'duplicated mapping key' },
	{ what: 'not UTF-8', sourceFormat: 'json', fileBody: notUtf8, fault: 'not valid UTF-8' },
	{ what: 'another document', sourceFormat: 'json', fileBody: '{}', fault: 'is not an OpenAPI 3 document' },
];

const waitingFor = { count: caseList.length };
caseList.forEach(({ what, sourceFormat, fileBody, fault }, index) => {
	const sourcePath = path.join(sourceFolder, `${index}.${sourceFormat}`);
	fs.writeFileSync(sourcePath, fileBody);
	readDocument({ sourcePath, sourceFormat }, (err, result) => {
		if (fault) {
			checkIncludes(what, err, fault);
		} else {
			checkEqual(what, [err, result], ['', { document }]);
		}
		waitingFor.count -= 1;
		if (waitingFor.count === 0) {
			finish();
		}
	});
});
