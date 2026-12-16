'use strict';

// Makes a file of published addresses with no rows, in the format the educore website reads.
//
//     node devTools/prepareDatabase/makeEmptyAddressFile.js --addressFilePath=PATH [--agentsFromFilePath=PATH]
//
// --agentsFromFilePath copies the agents (publishers, judges, people) from another address file, and
// nothing else, so that a manifest can be published into the new one.

const commandLineParser = require('qtools-parse-command-line');
const { makeEmptyAddressFile } = require('../../frameworkLib/stores/stores');

const { values } = commandLineParser.getParameters();
const [addressFilePath] = values.addressFilePath || [];
const [agentsFromFilePath] = values.agentsFromFilePath || [];

if (!addressFilePath) {
	console.error('makeEmptyAddressFile: give --addressFilePath');
	process.exitCode = 1;
} else {
	makeEmptyAddressFile({ addressFilePath, agentsFromFilePath }, (err) => {
		if (err) {
			console.error(`makeEmptyAddressFile: ${err}`);
			process.exitCode = 1;
			return;
		}
		console.log(`made ${addressFilePath}`);
	});
}
