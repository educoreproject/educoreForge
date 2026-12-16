'use strict';

// Is the new source download of one standard the old one? It needs no graph and opens no database.
//
//     node devTools/benchTests/compareSourceZip.js --standardKey=lif --oldFolder=PATH [--layerKeyList=guide,textRepair]
//
// oldFolder is a folder the old tool wrote, such as dataStores/downloadArtifacts/GOLD_261030_useCases; it is only read.
// Its <standardKey>-source.zip is unzipped into a scratch folder and set beside the new zip's entries. It prints:
//   - each publisher's file (every entry under source/) that is new, gone or changed, and how many are the same (gate D2);
//   - whether the new zip, given the old README_DOWNLOAD.md in place of its own, is the old zip byte for byte (gate D1);
//   - how the new README differs from the old, line by line, given the run's facts as the old README states them.
// The snapshot keys are the plugin's own: --snapshotKey=NN when the standard has more than one.

const commandLineParser = require('qtools-parse-command-line');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { makeSourceZip } = require('../../toolLib/downloads/lib/makeSourceZip');
const { buildZipBuffer } = require('../../toolLib/downloads/lib/writeZip');
const rules = require('../../toolLib/downloads/lib/downloadRules.json');

const { values } = commandLineParser.getParameters();
const [standardKey] = values.standardKey || [];
const [oldFolder] = values.oldFolder || [];
const layerKeyList = (values.layerKeyList || []).join(',').split(',').filter(Boolean);
const programFolder = path.join(__dirname, '..', '..');
const settings = { plugins: { extraPluginFolderList: [] } };

const soleFolderIn = (folderPath) => {
	const nameList = fs.existsSync(folderPath) ? fs.readdirSync(folderPath).filter((name) => !name.startsWith('.')) : [];
	return nameList.length === 1 ? nameList[0] : '';
};

const listFiles = (folderPath) =>
	fs
		.readdirSync(folderPath, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(folderPath, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
		.sort();

if (!standardKey || !oldFolder) {
	process.stderr.write('give --standardKey and --oldFolder\n');
	process.exit(1);
}

const standardFacts = require(path.join(programFolder, 'standardLib', standardKey, 'standardFacts.json'));
const snapshotKey = (values.snapshotKey || [soleFolderIn(path.join(programFolder, 'standardLib', standardKey, 'sourceFiles'))])[0];
const layerList = layerKeyList.map((layerKey) => ({
	layerKey,
	snapshotKey: soleFolderIn(path.join(programFolder, 'standardLib', standardKey, 'layers', layerKey, 'sourceFiles')),
}));
const oldZipPath = path.join(oldFolder, `${standardKey}-source.zip`);

// The run's facts as the old README states them, so that its words can be compared with the new ones line by line.
const oldReadmeText = execFileSync('unzip', ['-p', oldZipPath, 'README_DOWNLOAD.md']).toString();
const oldFactOf = (pattern) => (pattern.exec(oldReadmeText) || [])[1] || 'not in the old README';
const oldFacts = {
	graphName: oldFactOf(/^- Graph: `(.*)`$/m),
	graphContractSha256: oldFactOf(/^- Graph contract sha256: `(.*)`$/m),
	generatedDate: oldFactOf(/^- Generated: (.*)$/m),
	comparisonLimitText: oldFactOf(/^> (.*)$/m),
};
const scratchFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'compareSourceZip-'));
const taskList = new taskListPlus();

taskList.push((args, next) => {
	makeSourceZip(
		{
			settings,
			rules,
			standard: {
				...{ standardKey, snapshotKey, standardName: standardFacts.standardSource },
				...{ standardFamily: standardFacts.standardFamily, version: 'bench' },
			},
			layerList,
			graphFacts: oldFacts,
			comparisonLimitText: oldFacts.comparisonLimitText,
			graphUnavailableReason: '',
		},
		(err, made) => next(err, { ...args, made })
	);
});

taskList.push((args, next) => {
	execFileSync('unzip', ['-q', oldZipPath, '-d', path.join(scratchFolder, 'old')]);
	const oldFolderPath = path.join(scratchFolder, 'old');
	const oldPathList = listFiles(oldFolderPath).filter((entryPath) => entryPath.startsWith('source/'));
	const newEntryByPath = new Map(args.made.zipEntryList.map((zipEntry) => [zipEntry.entryPath, zipEntry.contentBuffer]));
	const newPathList = [...newEntryByPath.keys()].filter((entryPath) => entryPath.startsWith('source/')).sort();
	const sameList = oldPathList.filter((entryPath) => newEntryByPath.has(entryPath) && newEntryByPath.get(entryPath).equals(fs.readFileSync(path.join(oldFolderPath, entryPath))));
	const changedList = oldPathList.filter((entryPath) => newEntryByPath.has(entryPath) && !sameList.includes(entryPath));
	const goneList = oldPathList.filter((entryPath) => !newEntryByPath.has(entryPath));
	const addedList = newPathList.filter((entryPath) => !oldPathList.includes(entryPath));
	process.stdout.write(`${standardKey} D2: ${sameList.length} of ${oldPathList.length} old source files the same\n`);
	[...changedList.map((entryPath) => `  changed ${entryPath}`), ...goneList.map((entryPath) => `  gone    ${entryPath}`), ...addedList.map((entryPath) => `  new     ${entryPath}`)].forEach((line) =>
		process.stdout.write(`${line}\n`)
	);
	next('', { ...args, oldFolderPath });
});

taskList.push((args, next) => {
	const oldReadmeBuffer = fs.readFileSync(path.join(args.oldFolderPath, 'README_DOWNLOAD.md'));
	const zipEntryList = args.made.zipEntryList.map((zipEntry) =>
		zipEntry.entryPath === 'README_DOWNLOAD.md' ? { ...zipEntry, contentBuffer: oldReadmeBuffer } : zipEntry
	);
	buildZipBuffer({ zipEntryList }, (err, { zipBuffer } = {}) => {
		const oldZipBuffer = fs.readFileSync(oldZipPath);
		const isSame = !err && zipBuffer.equals(oldZipBuffer);
		process.stdout.write(`${standardKey} D1: with the old README, the zip is ${isSame ? 'the old one, byte for byte' : 'NOT the old one'} (${oldZipBuffer.length} old bytes, ${zipBuffer ? zipBuffer.length : 0} new)\n`);
		next(err, args);
	});
});

taskList.push((args, next) => {
	const oldLineList = fs.readFileSync(path.join(args.oldFolderPath, 'README_DOWNLOAD.md'), 'utf8').split('\n');
	const newLineList = args.made.readmeText.split('\n');
	const differentList = oldLineList
		.map((oldLine, index) => (oldLine === newLineList[index] ? '' : `  line ${index + 1}\n    old: ${oldLine.slice(0, 150)}\n    new: ${(newLineList[index] || '').slice(0, 150)}`))
		.filter(Boolean);
	process.stdout.write(`${standardKey} README: ${differentList.length} of ${oldLineList.length} lines differ (old ${oldLineList.length} lines, new ${newLineList.length})\n${differentList.join('\n')}\n`);
	next('', args);
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(scratchFolder, { recursive: true });
	if (err) {
		process.stderr.write(`${err}\n`);
		process.exitCode = 1;
	}
});
