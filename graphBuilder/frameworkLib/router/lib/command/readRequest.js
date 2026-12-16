'use strict';

// Gets the request as { switches, values, fileList }: from the command line if there is anything on
// it, and otherwise as JSON from standard input.
// So a program that starts this one with a command line can leave standard input open.

const commandLineParser = require('qtools-parse-command-line');

const { tryToRun } = require('../../../pluginCaller/lib/callMethod');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const howToAsk = 'Give a command line, or JSON on standard input';
const jsonForm = '{ "switches": {}, "values": {}, "fileList": [] }';

const isObject = (thing) => thing !== null && typeof thing === 'object' && !Array.isArray(thing);

const readJson = ({ inputText }) => {
	if (!inputText.trim()) {
		return { err: `${moduleName}: nothing was asked. ${howToAsk}` };
	}
	const { thrownText, result: request } = tryToRun(() => JSON.parse(inputText));
	if (thrownText) {
		return { err: `${moduleName}: standard input isn't JSON: ${thrownText}` };
	}
	const { switches = {}, values = {}, fileList = [], ...others } = isObject(request) ? request : { request };
	const isRight = isObject(switches) && isObject(values) && Array.isArray(fileList);
	return isRight && Object.keys(others).length === 0
		? { err: '', request: { switches, values, fileList } }
		: { err: `${moduleName}: the JSON request must have the form ${jsonForm}` };
};

// readRequest({ argumentCount, inputStream }, callback) -> { request, resultForm }
const readRequest = ({ argumentCount, inputStream }, callback) => {
	if (argumentCount > 0) {
		const { switches, values, fileList } = commandLineParser.getParameters({ noFunctions: true });
		callback('', { request: { switches, values, fileList }, resultForm: 'text' });
		return;
	}
	if (inputStream.isTTY) {
		callback(`${moduleName}: nothing was asked. ${howToAsk}`);
		return;
	}
	let inputText = '';
	inputStream.setEncoding('utf8');
	inputStream.on('data', (part) => {
		inputText += part;
	});
	inputStream.on('end', () => {
		const { err, request } = readJson({ inputText });
		callback(err, { request, resultForm: 'json' });
	});
};

module.exports = { readRequest };
