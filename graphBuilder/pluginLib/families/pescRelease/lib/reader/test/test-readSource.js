'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readJson = require('../../../../../readers/readJson');
const makeReadSource = require('../readSource');
const { checkEqual, checkIncludes, finish } = require('../../../../../../test/testKit');

const readSource = makeReadSource({ pluginLib: { readJson } });
const sourcePath = fs.mkdtempSync(path.join(os.tmpdir(), 'readSource-'));
const schemaText = (definitionText, name = 'core:Main') =>
	`<xs:schema targetNamespace="urn:org:pesc:${name}:v1.0.0">${definitionText}</xs:schema>`;
const sha256Of = (text) => crypto.createHash('sha256').update(text).digest('hex');
const writeFile = (fileName, content) => fs.writeFileSync(path.join(sourcePath, fileName), content);

writeFile('b.xsd', schemaText(''));
const rootElementText = '<xs:element name="Note" type="xs:string"/>';
const messageText = (definitionText) => schemaText(definitionText, 'message:Main').replace('<xs:schema', '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"');
writeFile('a.xsd', messageText(rootElementText));
writeFile('readMe.md', 'not a schema');
const releaseManifest = {
	copiedFromManifest: { manifestFormat: 'format/1', sourceCorpus: { corpusDigest: 'abc' } },
	releaseEntry: {
		releaseName: 'Note_v1.0.0',
		standard: 'Note',
		version: '1.0.0',
		closureDigest: 'def',
		closureDate: null,
		closureDateEvidence: {},
		verdict: 'clean',
		pinDecisionsApplied: [],
		librariesNamed: [],
		memberFiles: [
			{ filename: 'a.xsd', sha256: sha256Of(messageText(rootElementText)) },
			{ filename: 'b.xsd', sha256: sha256Of(schemaText('')) },
		],
	},
};
writeFile('manifest.json', JSON.stringify(releaseManifest));
const writeManifestWith = (fileName, changedFields) =>
	writeFile(fileName, JSON.stringify({ ...releaseManifest, releaseEntry: { ...releaseManifest.releaseEntry, ...changedFields } }));
const [memberA, memberB] = releaseManifest.releaseEntry.memberFiles;
writeManifestWith('poorManifest.json', { version: undefined });
writeManifestWith('oneMember.json', { memberFiles: [memberA] });
writeManifestWith('threeMembers.json', { memberFiles: [memberA, memberB, { filename: 'c.xsd', sha256: 'x' }] });
writeManifestWith('otherMember.json', { memberFiles: [memberA, { ...memberB, sha256: 'x' }] });
fs.mkdirSync(path.join(sourcePath, 'donors'));
fs.mkdirSync(path.join(sourcePath, 'empty'));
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
		checkEqual('the manifest', parsed.releaseManifest, releaseManifest);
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
checkRefused('a folder without a schema', { sourcePath: path.join(sourcePath, 'empty') }, 'no .xsd file in');
checkRefused('facts without the manifest', { extraSourcePathByName: {} }, 'has no releaseManifestEntry');
checkRefused(
	'a manifest that is not JSON',
	{ extraSourcePathByName: { releaseManifestEntry: path.join(sourcePath, 'readMe.md') } },
	'readMe.md',
);

checkRefused(
	'a manifest that lacks a field',
	{ extraSourcePathByName: { releaseManifestEntry: path.join(sourcePath, 'poorManifest.json') } },
	'lacks releaseEntry.version',
);

const checkManifestRefused = (what, manifestName, part) =>
	checkRefused(what, { extraSourcePathByName: { releaseManifestEntry: path.join(sourcePath, manifestName) } }, part);
checkManifestRefused('a file that the manifest lacks', 'oneMember.json', "oneMember.json: b.xsd isn't one of its files");
checkManifestRefused('a file that the folder lacks', 'threeMembers.json', "c.xsd wasn't found");
checkManifestRefused('another checksum', 'otherMember.json', 'b.xsd has another checksum there');

taskList.push((args, next) => {
	writeFile('a.xsd', messageText(rootElementText + rootElementText.replace('Note', 'Letter')));
	next('', args);
});
checkRefused('two elements in the message file', {}, 'a.xsd has to define one element. It has: Note, Letter');

taskList.push((args, next) => {
	writeFile('a.xsd', messageText(''));
	next('', args);
});
checkRefused('a message file without an element', {}, 'It has: none');

taskList.push((args, next) => {
	writeFile('a.xsd', messageText(rootElementText));
	writeFile('b.xsd', schemaText('', 'message:Other'));
	next('', args);
});
checkRefused('two message files', {}, 'a release has one message file. These are: a.xsd, b.xsd');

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
