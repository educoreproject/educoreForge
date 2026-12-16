'use strict';

// Runs the downloads gate on a folder of mapping-layer files, as -makeDownloads runs it before moving files into place.
// Gate L7, and the way to see the gate go red: change one cell in a copy and run this on the copy.
//
//     node devTools/benchTests/gatePublicationFolder.js --folder=PATH --sssomProgram=PATH --linkmlValidateProgram=PATH
//         --sssomSchemaFile=PATH
//
// folder holds mappingLayers/ (comparePublications.js --writeFolder writes one). It prints one line per file that is not
// green, and the totals, and exits 1 unless all are green.

const fs = require('fs');
const path = require('path');
const commandLineParser = require('qtools-parse-command-line');

const { gatePublications } = require('../../toolLib/downloads/lib/publications/gatePublications');

const { values } = commandLineParser.getParameters();
const valueOf = (name) => (values[name] || [])[0];
const say = (text) => process.stdout.write(`${text}\n`);

const filePathListOf = (folderPath) =>
	fs.readdirSync(folderPath, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filePathListOf(path.join(folderPath, entry.name)) : [path.join(folderPath, entry.name)]));

const folderPath = valueOf('folder');
const fileList = filePathListOf(path.join(folderPath, 'mappingLayers')).map((filePath) => ({ relativePath: path.relative(folderPath, filePath), contentText: fs.readFileSync(filePath, 'utf8') }));
const gateSettings = { sssomProgram: valueOf('sssomProgram'), linkmlValidateProgram: valueOf('linkmlValidateProgram'), sssomSchemaFile: valueOf('sssomSchemaFile') };
gatePublications({ folderPath, fileList, gateSettings }, (err, { allGreen, fileReportList } = {}) => {
	if (err) {
		say(err);
		process.exit(1);
	}
	fileReportList
		.filter(({ isGreen }) => !isGreen)
		.forEach(({ relativePath, check, detail }) => say(`RED  ${relativePath}: ${Object.keys(check).filter((name) => !check[name]).join(', ')} ${String(detail || '').slice(0, 400)}`));
	const countByKind = fileReportList.reduce((soFar, { kind, isGreen }) => ({ ...soFar, [`${kind} ${isGreen ? 'green' : 'red'}`]: (soFar[`${kind} ${isGreen ? 'green' : 'red'}`] || 0) + 1 }), {});
	const rowTotal = fileReportList.filter(({ kind }) => kind === 'set').reduce((soFar, { rowCount }) => soFar + rowCount, 0);
	say(`${allGreen ? 'ALL GREEN' : 'RED'}: ${JSON.stringify(countByKind)}; ${rowTotal} set rows, every record_id recomputed where green`);
	process.exit(allGreen ? 0 : 1);
});
