'use strict';

// Waits until a container that was just started answers a query. If it has died, stops at once and says
// what it last wrote.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { runDocker } = require('./runDocker');
const { logLineCount } = require('../containerSettings.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const millisecondsBetweenTries = 500;

// --------------------------------------------------
// WHY DID IT DIE

const describeDeath = ({ graphName }, callback) => {
	runDocker({ argumentList: ['logs', '--tail', String(logLineCount), graphName] }, (err, output) => {
		callback(`${graphName} stopped while it was starting. ${err || `Its log:\n${output.stdout}${output.stderr}`}`);
	});
};

// --------------------------------------------------
// ONE TRY

const tryOnce = ({ graphName, runQuery }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const localCallback = (err, output) => {
			if (err) {
				next(err);
				return;
			}
			if (output.stdout.trim() !== 'true') {
				describeDeath({ graphName }, next);
				return;
			}
			next('', args);
		};
		runDocker({ argumentList: ['inspect', '--format', '{{.State.Running}}', graphName] }, localCallback);
	});

	taskList.push((args, next) => {
		runQuery({ cypher: 'RETURN 1 AS one', readOnly: true }, (notReadyReason) => {
			next('', { ...args, notReadyReason });
		});
	});

	pipeRunner(taskList.getList(), {}, callback);
};

// --------------------------------------------------
// UNTIL IT ANSWERS

const waitUntilReady = ({ graphName, runQuery, readyTimeoutSeconds }, callback) => {
	const deadline = Date.now() + readyTimeoutSeconds * 1000;

	const tryAgain = () => {
		tryOnce({ graphName, runQuery }, (err, result) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			if (!result.notReadyReason) {
				callback('');
				return;
			}
			if (Date.now() > deadline) {
				callback(`${moduleName}: ${graphName} wasn't ready in ${readyTimeoutSeconds} seconds: ${result.notReadyReason}`);
				return;
			}
			setTimeout(tryAgain, millisecondsBetweenTries);
		});
	};
	tryAgain();
};

module.exports = { waitUntilReady };
