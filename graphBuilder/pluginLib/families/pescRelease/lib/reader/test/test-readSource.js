'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readSource = require('../readSource');
const { checkEqual, checkIncludes, finish } = require('../../../../../../test/testKit');

const sourcePath = fs.mkdtempSync(path.join(os.tmpdir(), 'readSource-'));
const schemaText = (definitionText) =>
	`<xs:schema targetNamespace="urn:org:pesc:core:Main:v1.0.0">${definitionText}</xs:schema>`;
const writeFile = (fileName, content) => fs.writeFileSync(path.join(sourcePath, fileName), content);

writeFile('b.xsd', schemaText(''));
writeFile('a.xsd', schemaText('<xs:complexType name="T"/>'));
writeFile('readMe.md', 'not a schema');
writeFile('manifest.json', '{"releaseEntry":{"version":"1.0.0"}}');
fs.mkdirSync(path.join(sourcePath, 'donors'));
writeFile('donors/later.xsd', schemaText(''));

const extraSourcePathByName = {
	releaseManifestEntry: path.join(sourcePath, 'manifest.json'),
	'documentationDonor:later.xsd': path.join(sourcePath, 'donors/later.xsd'),
};
const request = { sourcePath, extraSourcePathByName };

const taskList = new taskListPlus();

taskList.push((args, next) => {
	readSource(request, (err, { parsed }) => {
		checkEqual('no error', err, '');
		checkEqual('schema files by name', parsed.schemaFileList.map(({ fileName }) => fileName), ['a.xsd', 'b.xsd']);
		checkEqual('size', parsed.schemaFileList[1].byteCount, 71);
		checkEqual('donors apart', parsed.donorSchemaFileList.map(({ fileName }) => fileName), ['later.xsd']);
		checkEqual('the manifest', parsed.releaseManifest, { releaseEntry: { version: '1.0.0' } });
		next('', args);
	});
});

taskList.push((args, next) => {
	const noDonor = { releaseManifestEntry: extraSourcePathByName.releaseManifestEntry };
	readSource({ sourcePath, extraSourcePathByName: noDonor }, (err, { parsed }) => {
		checkEqual('no donors', [err, parsed.donorSchemaFileList], ['', []]);
		next('', args);
	});
});

const checkRefused = (what, changedRequest, part) =>
	taskList.push((args, next) => {
		readSource({ ...request, ...changedRequest }, (err) => {
			checkIncludes(what, err, part);
			next('', args);
		});
	});

checkRefused('no such folder', { sourcePath: path.join(sourcePath, 'nowhere') }, 'ENOENT');
checkRefused('facts without the manifest', { extraSourcePathByName: {} }, 'has no releaseManifestEntry');
checkRefused(
	'a manifest that is not JSON',
	{ extraSourcePathByName: { releaseManifestEntry: path.join(sourcePath, 'readMe.md') } },
	'readMe.md',
);

taskList.push((args, next) => {
	writeFile('b.xsd', schemaText('<xs:element name="E" type="T"/>'));
	next('', args);
});
checkRefused('a name that means nothing', {}, "1 names without one meaning\nb.xsd: type 'T'");

taskList.push((args, next) => {
	writeFile('b.xsd', schemaText('\n<xs:notation/>'));
	next('', args);
});
checkRefused('an unknown tag is named, with its file and line', {}, 'b.xsd: 1 faults\nline 2, xs:notation');

taskList.push((args, next) => {
	writeFile('b.xsd', Buffer.from([0x3c, 0xe9, 0x3e]));
	next('', args);
});
checkRefused('bytes that are not UTF-8', {}, 'b.xsd: not UTF-8');

pipeRunner(taskList.getList(), {}, () => {
	fs.rmSync(sourcePath, { recursive: true });
	finish();
});
