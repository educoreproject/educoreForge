'use strict';

// Makes standards graphs. -help says what can be asked, and commandTable.json which tools do it.

const path = require('path');

process.global = { xLog: require('qtools-x-log') };

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { readCommand, helpText } = require('./frameworkLib/router/lib/readCommand');
const { readSettings } = require('./frameworkLib/router/lib/readSettings');
const { openStores } = require('./frameworkLib/stores/stores');
const { openTools } = require('./frameworkLib/router/lib/openTools');
const { wordError } = require('./frameworkLib/router/lib/wordError');
const { printResult } = require('./frameworkLib/router/lib/printResult');

const { xLog } = process.global;

// The project's system folder, from wherever in it this program is.
const systemFolder = __dirname.replace(/^(.*\/system)\/.*$/, '$1');
const instancesFolder = path.join(systemFolder, 'configs', 'instanceSpecific');

// --------------------------------------------------
// RUN ONE COMMAND

const runCommand = ({ command }, callback) => {
	const taskList = new taskListPlus();
	let openedStores;
	let openedTools;

	taskList.push((args, next) => {
		readSettings({ environment: process.env, instancesFolder }, (err, settings) => next(err, { ...args, settings }));
	});

	taskList.push((args, next) => {
		openStores(args.settings.stores, (err, stores) => {
			openedStores = stores;
			next(err, { ...args, stores });
		});
	});

	taskList.push((args, next) => {
		const { settings, stores } = args;
		openTools({ command, settings, stores }, (err, opened) => {
			openedTools = opened;
			next(err, { ...args, ...opened });
		});
	});

	taskList.push((args, next) => {
		const run = require(`./frameworkLib/router/lib/commands/${command.commandName}`)(args);
		run(command, (err, result) => next(err, { ...args, result }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (openedStores) {
			openedStores.close();
		}
		const spentText = openedTools ? openedTools.spendGuard.describeSpending() : '';
		callback(err && [err, spentText].filter(Boolean).join('. '), err ? undefined : args.result);
	});
};

// --------------------------------------------------
// ANSWER AND END
// Node ends quietly, as if all were well, when something never calls back. It says so first.

process.once('beforeExit', () => {
	endWithError('graphBuilder: the program ran out of work before it had an answer. The step named last never finished');
});

const endWithError = (err) => {
	process.stderr.write(`${wordError(err)}\n`, () => process.exit(1));
};

const showResult = ({ result, resultForm }) => {
	// a graph that failed promotion is an answer, and still not a success
	const exitCode = result.passed === false ? 1 : 0;
	printResult({ result, resultForm, outputStream: process.stdout }, (err) => {
		if (err) {
			endWithError(err);
			return;
		}
		process.exit(exitCode);
	});
};

readCommand({ argumentCount: process.argv.length - 2, inputStream: process.stdin }, (commandErr, request) => {
	if (commandErr) {
		endWithError(commandErr);
		return;
	}
	const { command, resultForm } = request;
	if (command.commandName === 'help') {
		process.stdout.write(helpText, () => process.exit(0));
		return;
	}
	xLog.status(`graphBuilder ${command.commandName}`);
	runCommand({ command }, (err, result) => {
		if (err) {
			endWithError(err);
			return;
		}
		showResult({ result, resultForm });
	});
});
