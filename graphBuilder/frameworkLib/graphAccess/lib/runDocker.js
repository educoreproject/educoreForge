'use strict';

// Runs one docker command. Gives what it wrote.
//
// The error is docker's own words, never the command line, and a secret goes in `environment`, not in
// `argumentList`: arguments can be read by every program on the machine.

const { execFile } = require('child_process');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const mostOutputBytes = 64 * 1024 * 1024;

const runDocker = ({ argumentList, environment }, callback) => {
	const options = { encoding: 'utf8', maxBuffer: mostOutputBytes, env: { ...process.env, ...environment } };

	execFile('docker', argumentList, options, (error, stdout, stderr) => {
		if (error) {
			const reason = stderr.trim() || `ended with ${error.code}`;
			callback(`${moduleName}: docker ${argumentList[0]}: ${reason}`, { stdout, stderr });
			return;
		}
		callback('', { stdout, stderr });
	});
};

module.exports = { runDocker };
