'use strict';

// =====================================================================================
// shape-check — one SHACL shape of the EDUcore ontology, run by pySHACL over one N-Triples slice
// =====================================================================================
//
// educoreOntologyForge Phase 6. The build's view of a graph (lib/graph-view) is checked against the ontology's own shapes
// by an engine that shares no code with ours: pySHACL, in a Python environment of its own (the independent RDF check's
// pattern, lib/rdf-independent-check, in a separate environment so that check is never disturbed).
//
//   shapeCheck.venvDirPathFor(getConfig) -> { value } | { error }
//       the environment's home, the REQUIRED setting [ontologyShapeCheck] shapeCheckVenvDirPath in graphBuilder.ini
//   shapeCheck.ensureEnvironment({ venvDirPath }, callback(errorText, { pythonPath, created, packageVersionList }))
//       creates the environment on first use with the pinned packages (pinnedPythonPackageList.json), and on EVERY call
//       reads the installed versions back and refuses by name when one differs from the pin
//   shapeCheck.runShape({ pythonPath, ontologyFilePath, shapesFilePath, shapeIri, dataFilePath }, callback(errorText, shapeRun))
//       shapeRun { shapeIri, verdict ('pass' | 'fail'), conforms, focusNodeCount, violationCount,
//                  violationList [{ focusNode, resultPath, message, sourceShape }], tripleCount, validateSeconds,
//                  peakMemoryMegabytes, runSeconds }
//
// WHAT THIS MODULE WILL NOT DO: guess. A missing python3, an environment it cannot make, a version that is not the pin, a
// shape the file does not hold or holds deactivated, a target form it cannot count: each is an error naming the cause, and
// no verdict. An unavailable check must never read as a passing one.
//
// Async style: callback(errorText, result); no async/await; try/catch only to translate the runner's JSON at the boundary.

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const vocabulary = require(path.join(__dirname, '..', 'vocabulary', 'vocabulary'));
const { readRequiredSetting } = require(path.join(__dirname, '..', 'required-setting', 'required-setting'));

const moduleName = path.basename(__filename).replace(/\.js$/, '');

const RUNNER_SCRIPT_PATH = path.join(__dirname, 'lib', 'runShapes.py');
const PINNED_PACKAGE_LIST = JSON.parse(fs.readFileSync(path.join(__dirname, 'pinnedPythonPackageList.json'), 'utf8')).pinnedPackageList;

// Measured in Phase 1 on DEMO_currentAll_261206: ElementShape 134,567 elements, about 155 s and 6.2 GB. A run past half an
// hour is stopped and reported as an error, never as a verdict.
const SHAPE_RUN_TIMEOUT_MILLISECONDS = 30 * 60 * 1000;
const PIP_INSTALL_TIMEOUT_MILLISECONDS = 15 * 60 * 1000;
const RUNNER_OUTPUT_BYTE_LIMIT = 512 * 1024 * 1024;

const venvDirPathFor = (getConfig) =>
	readRequiredSetting({
		getConfig,
		sectionName: 'ontologyShapeCheck',
		settingName: 'shapeCheckVenvDirPath',
		whatItNames: `the Python environment (pySHACL and rdflib at ${PINNED_PACKAGE_LIST.map((onePackage) => `${onePackage.packageName} ${onePackage.version}`).join(', ')}) the ontology shape check creates on first use and runs in`,
		askedBy: moduleName,
	});

// versionRefusalOf — PURE: the installed list against the pin, every package by name, or '' when they agree
const versionRefusalOf = ({ installedPackageList, pinnedPackageList } = {}) => {
	if (!Array.isArray(installedPackageList) || !Array.isArray(pinnedPackageList)) {
		return `${moduleName}: the installed and the pinned package lists are both required`;
	}
	const disagreementList = pinnedPackageList
		.map((onePin) => ({ onePin, installed: installedPackageList.find((onePackage) => onePackage.packageName === onePin.packageName) }))
		.filter(({ onePin, installed }) => !installed || installed.version !== onePin.version)
		.map(({ onePin, installed }) => `${onePin.packageName} is ${installed ? installed.version : 'absent'}, pinned ${onePin.version}`);
	return disagreementList.length === 0 ? '' : `${moduleName} REFUSED: the shape-check environment does not hold the pinned packages (${disagreementList.join('; ')}); it is not used as it stands. Remove the environment directory and the next run recreates it with the pin.`;
};

// runnerAnswerOf — runs runShapes.py with one request; the runner's own refusal (stderr, exit 2) is passed through by name
const runnerAnswerOf = ({ pythonPath, request, timeoutMilliseconds }, callback) => {
	execFile(pythonPath, ['-I', RUNNER_SCRIPT_PATH, JSON.stringify(request)], { timeout: timeoutMilliseconds, maxBuffer: RUNNER_OUTPUT_BYTE_LIMIT }, (runError, stdoutText, stderrText) => {
		if (runError) {
			callback(`${moduleName}: the runner failed for ${request.requestKind}${request.shapeIri ? ` ${request.shapeIri}` : ''}: ${String(stderrText || '').trim() || runError.message}`);
			return;
		}
		let answer;
		let parseFaultText = '';
		try {
			answer = JSON.parse(stdoutText);
		} catch (parseError) {
			parseFaultText = parseError.message;
		}
		if (parseFaultText) {
			callback(`${moduleName}: the runner's answer does not parse (${parseFaultText}): ${String(stdoutText).slice(0, 300)}`);
			return;
		}
		callback('', answer);
	});
};

const installedVersionsChecked = ({ pythonPath, created }, callback) => {
	runnerAnswerOf({ pythonPath, request: { requestKind: 'packageVersionList' }, timeoutMilliseconds: SHAPE_RUN_TIMEOUT_MILLISECONDS }, (runnerError, answer) => {
		if (runnerError) {
			callback(runnerError);
			return;
		}
		const refusalText = versionRefusalOf({ installedPackageList: answer.packageVersionList, pinnedPackageList: PINNED_PACKAGE_LIST });
		if (refusalText) {
			callback(refusalText);
			return;
		}
		callback('', { pythonPath, created, packageVersionList: answer.packageVersionList, pythonVersion: answer.pythonVersion });
	});
};

const ensureEnvironment = ({ venvDirPath } = {}, callback) => {
	if (typeof venvDirPath !== 'string' || !path.isAbsolute(venvDirPath)) {
		callback(`${moduleName}.ensureEnvironment: venvDirPath (an absolute path, from venvDirPathFor) is required; got ${JSON.stringify(venvDirPath)}`);
		return;
	}
	const venvPythonPath = path.join(venvDirPath, 'bin', 'python');
	if (fs.existsSync(venvPythonPath)) {
		installedVersionsChecked({ pythonPath: venvPythonPath, created: false }, callback);
		return;
	}
	execFile('python3', ['--version'], (versionError) => {
		if (versionError) {
			callback(`${moduleName}: python3 is not available (${versionError.message}); the shape check cannot run and gives no verdict`);
			return;
		}
		fs.mkdirSync(path.dirname(venvDirPath), { recursive: true });
		execFile('python3', ['-m', 'venv', venvDirPath], (venvError) => {
			if (venvError) {
				callback(`${moduleName}: could not create the environment at ${venvDirPath}: ${venvError.message}`);
				return;
			}
			const pinList = PINNED_PACKAGE_LIST.map((onePackage) => `${onePackage.packageName}==${onePackage.version}`);
			execFile(path.join(venvDirPath, 'bin', 'pip'), ['install', '--quiet', ...pinList], { timeout: PIP_INSTALL_TIMEOUT_MILLISECONDS }, (installError, installStdout, installStderr) => {
				if (installError) {
					callback(`${moduleName}: could not install ${pinList.join(' ')} into ${venvDirPath}: ${String(installStderr || '').trim() || installError.message}`);
					return;
				}
				installedVersionsChecked({ pythonPath: venvPythonPath, created: true }, callback);
			});
		});
	});
};

const RUN_SHAPE_REQUIRED_NAME_LIST = Object.freeze(['pythonPath', 'ontologyFilePath', 'shapesFilePath', 'shapeIri', 'dataFilePath']);

const runShape = (runShapeArguments, callback) => {
	const shapeArguments = runShapeArguments || {};
	const absentName = RUN_SHAPE_REQUIRED_NAME_LIST.find((oneName) => typeof shapeArguments[oneName] !== 'string' || shapeArguments[oneName] === '');
	if (absentName !== undefined) {
		callback(`${moduleName}.runShape: ${absentName} is required (a non-empty string) and has no default`);
		return;
	}
	const missingFileList = ['ontologyFilePath', 'shapesFilePath', 'dataFilePath'].filter((oneName) => !fs.existsSync(shapeArguments[oneName]));
	if (missingFileList.length > 0) {
		callback(`${moduleName}.runShape: does not exist: ${missingFileList.map((oneName) => `${oneName} ${shapeArguments[oneName]}`).join(', ')}`);
		return;
	}
	const runStartMilliseconds = Date.now();
	const request = { requestKind: 'runShape', ontologyFilePath: shapeArguments.ontologyFilePath, shapesFilePath: shapeArguments.shapesFilePath, shapeIri: shapeArguments.shapeIri, dataFilePath: shapeArguments.dataFilePath };
	runnerAnswerOf({ pythonPath: shapeArguments.pythonPath, request, timeoutMilliseconds: SHAPE_RUN_TIMEOUT_MILLISECONDS }, (runnerError, answer) => {
		if (runnerError) {
			callback(runnerError);
			return;
		}
		if (typeof answer.conforms !== 'boolean' || !Number.isInteger(answer.focusNodeCount) || !Array.isArray(answer.violationList) || answer.violationList.length !== answer.violationCount) {
			callback(`${moduleName}.runShape: the runner's answer for ${shapeArguments.shapeIri} lacks conforms, focusNodeCount or a violation list of violationCount entries: ${JSON.stringify(answer).slice(0, 300)}`);
			return;
		}
		// conforms and an empty violation list must agree: an engine that says one and shows the other gives no verdict
		if (answer.conforms !== (answer.violationCount === 0)) {
			callback(`${moduleName}.runShape: pySHACL said conforms ${answer.conforms} with ${answer.violationCount} violation(s) for ${shapeArguments.shapeIri}; no verdict is drawn from a contradiction`);
			return;
		}
		callback('', {
			...answer,
			verdict: answer.conforms ? vocabulary.BUILD_ATTESTATION_VERDICT.PASS : vocabulary.BUILD_ATTESTATION_VERDICT.FAIL,
			runSeconds: Math.round((Date.now() - runStartMilliseconds) / 100) / 10,
		});
	});
};

module.exports = { venvDirPathFor, ensureEnvironment, runShape, versionRefusalOf, PINNED_PACKAGE_LIST, RUNNER_SCRIPT_PATH, moduleName };
