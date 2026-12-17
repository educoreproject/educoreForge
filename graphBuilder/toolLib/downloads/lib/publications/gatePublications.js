'use strict';

// The gate on the mapping-layer files before they are moved into place (TQ Q37: nothing reaches the downloads ungated).
//
//     gatePublications({ folderPath, fileList, gateSettings }, callback)
//       ->  callback(err, { allGreen, fileReportList })
//
// folderPath holds the files of fileList, already written. For each set: the record_id of every row recomputes from the
// row; sssom-py validate exits 0 and sssom-py parse keeps every row (checkWithSssomPy). For
// each registry: linkml-validate against the SSSOM schema finds no error, and every mapping_set_group is a status of
// registrationStatusList (linkml takes any text there). A held standard's rows are not looked for: mapping is not
// distribution (TQ Q38). gateSettings names the programs: { sssomProgram, linkmlValidateProgram, sssomSchemaFile }. err is
// only for a gate that could not run; a file that fails is a red report, not an err.

const path = require('path');
const { execFile } = require('child_process');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const rules = require('./layerSetRules.json');
const { recordIdCheckOf } = require('./recordIdCheck');
const { checkWithSssomPy } = require('../../../../frameworkLib/sssom/checkWithSssomPy');
const { parseSssomText } = require('../../../../frameworkLib/sssom/parseSssomText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const runProgram = ({ programPath, argumentList }, callback) =>
	execFile(programPath, argumentList, { encoding: 'utf8', maxBuffer: 1 << 29 }, (runError, stdoutText, stderrText) =>
		callback('', { exitCode: runError ? (typeof runError.code === 'number' ? runError.code : -1) : 0, outputText: `${stdoutText}\n${stderrText}`, startFault: runError && typeof runError.code !== 'number' ? runError.message : '' })
	);

// sssom-py's reading goes through frameworkLib/sssom/checkWithSssomPy, the one home of the rule that parse must keep every
// row (validate exits 0 after silently dropping one). Its err is the set's red, not a gate that could not run.
const gateSet = ({ filePath, contentText, gateSettings }, callback) => {
	const parsed = parseSssomText(contentText);
	const recordCheck = recordIdCheckOf({ setText: contentText });
	const rowCount = parsed.error ? -1 : parsed.rowList.length;
	checkWithSssomPy({ sssomProgram: gateSettings.sssomProgram, sssomFilePath: filePath, rowCount }, (sssomFault) => {
		callback('', {
			kind: 'set',
			rowCount,
			check: { recordIdRecomputes: recordCheck.error === undefined, sssomPyKeepsEveryRow: !sssomFault },
			detail: [recordCheck.error || '', sssomFault || ''].join(' ').trim(),
		});
	});
};

const statusPattern = /^\s+mapping_set_group: (".*")$/;
const unknownStatusListOf = (registryText) =>
	registryText
		.split('\n')
		.map((line) => statusPattern.exec(line))
		.filter(Boolean)
		.map((matched) => JSON.parse(matched[1]))
		.filter((status) => !rules.registrationStatusList.includes(status));

const gateRegistry = ({ filePath, contentText, gateSettings }, callback) =>
	runProgram({ programPath: gateSettings.linkmlValidateProgram, argumentList: ['-s', gateSettings.sssomSchemaFile, '-C', 'mapping registry', filePath] }, (err, linkmlRun) => {
		if (linkmlRun.startFault) {
			callback(`${moduleName}: linkml-validate could not be run (${gateSettings.linkmlValidateProgram}): ${linkmlRun.startFault}`);
			return;
		}
		const isValid = linkmlRun.exitCode === 0 && !linkmlRun.outputText.includes('[ERROR]');
		const unknownStatusList = unknownStatusListOf(contentText);
		callback('', {
			kind: 'registry',
			check: { linkmlValidates: isValid, everyStatusKnown: unknownStatusList.length === 0 },
			detail: [isValid ? '' : linkmlRun.outputText.slice(-600), unknownStatusList.length ? `unknown statuses: ${unknownStatusList.join(', ')}` : ''].join(' '),
		});
	});

// A context is JSON-LD with a @context: it is read back, and each term names an address.
const gateContext = ({ contentText }, callback) => {
	let contextDocument;
	try {
		contextDocument = JSON.parse(contentText);
	} catch (parseError) {
		callback('', { kind: 'context', check: { readsBack: false }, detail: parseError.message });
		return;
	}
	const termList = Object.entries((contextDocument && contextDocument['@context']) || {}).filter(([termName]) => !termName.startsWith('@'));
	callback('', { kind: 'context', check: { readsBack: termList.length > 0 && termList.every(([, definition]) => /^https?:\/\//.test((definition || {})['@id'] || '')) } });
};

// Which gate a file goes through, by the end of its path; a file under mappingLayers/ that matches none is refused.
const gateByFileEnd = [
	{ fileEnd: `/${rules.setFileName}`, gateFile: gateSet },
	{ fileEnd: '.sssom.yml', gateFile: gateRegistry },
	{ fileEnd: '.jsonld', gateFile: gateContext },
];
const gatedFolderStart = 'mappingLayers/';

const gatePublications = ({ folderPath, fileList, gateSettings }, callback) => {
	const missingSetting = ['sssomProgram', 'linkmlValidateProgram', 'sssomSchemaFile'].find((settingName) => !gateSettings[settingName]);
	if (missingSetting) {
		callback(`${moduleName}: the gate needs the setting ${missingSetting} ([sssom] sssomProgram, [downloads] linkmlValidateProgram and sssomSchemaFile)`);
		return;
	}
	const taskList = new taskListPlus();
	fileList
		.filter(({ relativePath }) => relativePath.startsWith(gatedFolderStart))
		.forEach(({ relativePath, contentText }) => {
			taskList.push((args, next) => {
				const gateRow = gateByFileEnd.find(({ fileEnd }) => relativePath.endsWith(fileEnd));
				if (!gateRow) {
					next(`${moduleName}: ${relativePath} is a file no gate knows`);
					return;
				}
				gateRow.gateFile({ filePath: path.join(folderPath, relativePath), relativePath, contentText, gateSettings }, (err, report) => {
					if (err) {
						next(err);
						return;
					}
					const isGreen = Object.values(report.check).every(Boolean);
					next('', { fileReportList: [...args.fileReportList, { relativePath, ...report, isGreen }] });
				});
			});
		});
	pipeRunner(taskList.getList(), { fileReportList: [] }, (err, { fileReportList } = {}) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', { allGreen: fileReportList.every(({ isGreen }) => isGreen), fileReportList });
	});
};

module.exports = { gatePublications };
