'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const { loadPluginLib } = require('../pluginLib');
const { checkEqual, checkIncludes, finish } = require('../../test/testKit');

// --------------------------------------------------
// A MADE-UP LIBRARY, WRITTEN TO A FOLDER OF ITS OWN

const makeLibrary = (textByPath) => {
	const pluginLibFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'test-pluginLib-'));
	Object.entries(textByPath).forEach(([relativePath, text]) => {
		fs.mkdirSync(path.dirname(path.join(pluginLibFolder, relativePath)), { recursive: true });
		fs.writeFileSync(path.join(pluginLibFolder, relativePath), text);
	});
	return pluginLibFolder;
};

const rightLibrary = {
	'pluginLib.js': 'throw new Error("not a helper")',
	'tools/double.js': 'module.exports = (number) => number * 2;',
	'tools/lib/hidden.js': 'throw new Error("not handed out")',
	'families/twins/twins.js': 'module.exports = ({ pluginLib }) => ({ makeFour: () => pluginLib.double(2) });',
};

const { err, pluginLib } = loadPluginLib({ pluginLibFolder: makeLibrary(rightLibrary) });
checkEqual('what is handed out', [err, Object.keys(pluginLib).sort(), Object.keys(pluginLib.families)], [
	'',
	['double', 'families'],
	['twins'],
]);
checkEqual('a family uses a helper', pluginLib.families.twins.makeFour(), 4);

checkIncludes(
	'a family without its file',
	loadPluginLib({ pluginLibFolder: makeLibrary({ ...rightLibrary, 'families/empty/notes.txt': 'x' }) }).err,
	'the family empty has no file',
);
checkIncludes(
	'two helpers of one name',
	loadPluginLib({ pluginLibFolder: makeLibrary({ ...rightLibrary, 'more/double.js': 'x' }) }).err,
	'two helpers are called double',
);

// --------------------------------------------------
// THE REAL ONE

const real = loadPluginLib({ pluginLibFolder: path.join(__dirname, '..') });
checkEqual('the real library loads', real.err, '');
checkEqual('the edge from the root to a class', real.pluginLib.vocabulary.rootEdgeTypeFor({ role: 'DmeClass' }), 'HAS_CLASS');

finish();
