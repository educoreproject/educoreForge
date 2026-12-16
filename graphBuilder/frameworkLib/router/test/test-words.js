'use strict';

// What a person reads when a recipe can't be read, and how an error is laid out.

const fs = require('fs');
const os = require('os');
const path = require('path');

const { readRecipe } = require('../lib/recipe/readRecipe');
const { wordError } = require('../lib/wordError');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

// --------------------------------------------------
// ERRORS

checkEqual('the module names go below', wordError('oneTool: oneStep: this: is wrong'), 'is wrong\n(oneTool > oneStep > this)');
checkEqual('no module names', wordError('reading a file: it is empty'), 'reading a file: it is empty');

// --------------------------------------------------
// RECIPE FILES

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'test-words-'));
const writeRecipe = (text) => {
	const recipePath = path.join(folder, 'recipe.json');
	fs.writeFileSync(recipePath, text);
	return recipePath;
};
const tryPath = ({ what, recipePath, expectedPart }, done) =>
	readRecipe({ recipePath }, (err) => {
		checkIncludes(what, err, expectedPart);
		done();
	});

const caseList = [
	{ what: 'a command without its hyphen', recipePath: 'list', expectedPart: 'A command begins with a hyphen: -list' },
	{ what: 'no such file', recipePath: '/nowhere.json', expectedPart: 'there is no such recipe file' },
	{ what: 'a folder', recipePath: folder, expectedPart: 'this is a folder' },
	{ what: 'an empty file', text: ' \n', expectedPart: 'the file is empty' },
	{ what: 'a forgotten comma', text: '{\n"a": 1\n"b": 2 }', expectedPart: "it isn't JSON at line 3, column 1" },
	{
		what: 'capitals in a name',
		text: '{ "recipeName": "a", "description": "b", "standardList": ["APPLE"], "bridgeList": [] }',
		expectedPart: 'must be small letters and digits only',
	},
];

const runNext = () => {
	const [oneCase] = caseList.splice(0, 1);
	if (!oneCase) {
		finish();
		return;
	}
	const { text, recipePath = writeRecipe(text) } = oneCase;
	tryPath({ ...oneCase, recipePath }, runNext);
};
runNext();
