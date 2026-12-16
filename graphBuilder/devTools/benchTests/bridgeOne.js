'use strict';

// Makes every bridge from one standard to another again, from the gold's base blocks and the saved
// answers, and compares it with the gold's: the links first, then the block IDs. It asks no judge.
//
//     node devTools/benchTests/bridgeOne.js --source=KEY --target=KEY --databaseFilePath=PATH
//         [--extraPluginFolder=PATH]
//         [--judgeName=NAME] [--questionFormName=NAME] --discriminator=WORD
//
// With another judge or wording, the links are compared with the ones the standard's own judge chose.

const commandLineParser = require('qtools-parse-command-line');
const { bridgeAndCompare, prepareToBridge } = require('./lib/bridgeAndCompare');

const { values } = commandLineParser.getParameters();
const [sourceKey] = values.source;
const [targetKey] = values.target;
const [databaseFilePath] = values.databaseFilePath;
const extraPluginFolderList = values.extraPluginFolder || [];
const otherJudge = Object.fromEntries(
	['judgeName', 'questionFormName', 'discriminator']
		.filter((fieldName) => values[fieldName])
		.map((fieldName) => [fieldName, values[fieldName][0]]),
);

const say = (text) => process.stdout.write(`${text}\n`);
say(`bridges ${sourceKey} to ${targetKey} from the gold's base blocks and the saved answers`);

const endWith = (err, isRight) => {
	if (err) {
		process.stderr.write(`${err}\n`);
	}
	process.exitCode = err || !isRight ? 1 : 0;
};

if (Boolean(otherJudge.judgeName || otherJudge.questionFormName) !== Boolean(otherJudge.discriminator)) {
	process.stderr.write('another judge or wording needs a --discriminator, and a --discriminator needs one of them\n');
	process.exit(1);
}

prepareToBridge({ databaseFilePath, extraPluginFolderList }, (prepareErr, bridgeParts) => {
	if (prepareErr) {
		endWith(prepareErr);
		return;
	}
	bridgeAndCompare({ ...bridgeParts, sourceKey, targetKey, otherJudge, say }, (err, isRight) => {
		bridgeParts.stores.close();
		endWith(err, isRight);
	});
});
