'use strict';

// Says whether a run of a recipe made the gold's blocks again.
//
//     node devTools/compareGold.js --runResultFilePath=PATH --recipeFilePath=PATH [--otherIdPlace='base KEY']
//
// The first file is the result of the run as JSON, so ask for the run with JSON:
//
//     echo '{ "switches": { "replay": true }, "fileList": ["RECIPE"] }' | ./graphBuilder > PATH
//
// --otherIdPlace names a block, as this prints it, that is known to get another ID than the gold's.
//
// Exit 0 means that every block the recipe asks for was made or kept, and is the gold's.

const fs = require('fs');

const JSON5 = require('json5');
const commandLineParser = require('qtools-parse-command-line');

const { compareResultWithGold } = require('./lib/compareResultWithGold');
const { blockList: goldBlockList } = require('./gold/goldBlockCounts.json');

const { values } = commandLineParser.getParameters({ noFunctions: true });
const [runResultFilePath] = values.runResultFilePath || [];
const [recipeFilePath] = values.recipeFilePath || [];

if (!runResultFilePath || !recipeFilePath) {
	process.stderr.write('compareGold: give --runResultFilePath and --recipeFilePath\n');
	process.exit(1);
}

const { comparedList, extraPlaceList, goldCount } = compareResultWithGold({
	result: JSON.parse(fs.readFileSync(runResultFilePath, 'utf8')),
	recipe: JSON5.parse(fs.readFileSync(recipeFilePath, 'utf8')),
	goldBlockList,
	otherIdPlaceList: values.otherIdPlace || [],
});

const wrongList = comparedList.filter(({ faultList }) => faultList.length > 0);
const sameCount = comparedList.filter(({ faultList, knownList }) => faultList.length + knownList.length === 0).length;
const isRight = comparedList.length > 0 && wrongList.length === 0 && extraPlaceList.length === 0;

comparedList.forEach(({ place, faultList, knownList }) => {
	if (faultList.length > 0) {
		console.log(`WRONG  ${place}: ${faultList.join('; ')}`);
		return;
	}
	console.log(knownList.length > 0 ? `known  ${place}: ${knownList.join('; ')}` : `same   ${place}`);
});
extraPlaceList.forEach((place) => console.log(`WRONG  ${place}: the gold has no such block`));
console.log(`${sameCount} of the ${comparedList.length} blocks asked for are the gold's. The gold has ${goldCount}`);
process.exitCode = isRight ? 0 : 1;
