'use strict';

// Makes every bridge from one standard to another again, from the gold's base blocks and the saved
// answers, and compares it with the gold's: the links first, then the block IDs. It asks no judge.
//
//     node devTools/benchTests/bridgeOne.js --source=KEY --target=KEY --databaseFilePath=PATH

const commandLineParser = require('qtools-parse-command-line');
const { bridgeAndCompare, prepareToBridge } = require('./lib/bridgeAndCompare');

const { values } = commandLineParser.getParameters();
const [sourceKey] = values.source;
const [targetKey] = values.target;
const [databaseFilePath] = values.databaseFilePath;

const say = (text) => process.stdout.write(`${text}\n`);
say(`bridges ${sourceKey} to ${targetKey} from the gold's base blocks and the saved answers`);

const endWith = (err, isRight) => {
	if (err) {
		process.stderr.write(`${err}\n`);
	}
	process.exitCode = err || !isRight ? 1 : 0;
};

prepareToBridge({ databaseFilePath }, (prepareErr, bridgeParts) => {
	if (prepareErr) {
		endWith(prepareErr);
		return;
	}
	bridgeAndCompare({ ...bridgeParts, sourceKey, targetKey, say }, (err, isRight) => {
		bridgeParts.stores.close();
		endWith(err, isRight);
	});
});
