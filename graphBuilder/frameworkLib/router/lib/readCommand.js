'use strict';

// Turns the command line, or JSON on standard input, into one command. From here on they are the same.
//
//     { commandName, toolNameList, spendLimit, recipePath, replay, manifestId, ... }, and resultForm:
//     json if the request came as JSON, otherwise text

const fs = require('fs');
const path = require('path');

const { readRequest } = require('./command/readRequest');
const { fitCommand } = require('./command/fitCommand');

const helpText = fs.readFileSync(path.join(__dirname, '..', 'helpText.txt'), 'utf8');

const whereHelpIs = 'graphBuilder -help shows how';

const readCommand = ({ argumentCount, inputStream }, callback) => {
	readRequest({ argumentCount, inputStream }, (requestErr, { request, resultForm } = {}) => {
		const { err, command } = requestErr ? { err: requestErr } : fitCommand(request);
		callback(err && `${err}\n${whereHelpIs}`, { command, resultForm });
	});
};

module.exports = { readCommand, helpText };
