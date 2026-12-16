'use strict';

// Are the mapping-layer files and hub card files rendered from a manifest what the old tool wrote? Gates L5 and L6.
//
//     node devTools/benchTests/comparePublications.js --databaseFilePath=PATH --publishedAddressFilePath=PATH
//         --manifestId=HEX --oldFolder=PATH [--writeFolder=PATH]
//
// It renders with the very function -makeDownloads calls (renderPublications), reading the store and the address file
// only, and sets each file beside the one under oldFolder (such as dataStores/downloadArtifacts/GOLD_261030_useCases,
// only read). For each file it prints SAME, DIFFERENT (with the first differing line), ONLY NEW or ONLY OLD. A set's
// rendering_of line names the program that rendered it, so that one value is set aside, and said so, before comparing.
// --writeFolder writes the new files there, for a look by eye or for the SSSOM gate.

const fs = require('fs');
const path = require('path');
const commandLineParser = require('qtools-parse-command-line');

const { openStores } = require('../../frameworkLib/stores/stores');
const { readRules } = require('../../toolLib/downloads/lib/readRules');
const { renderPublications } = require('../../toolLib/downloads/lib/publications/renderPublications');
const { renderedBy } = require('../../toolLib/downloads/lib/publications/layerSetRules.json');

const rulesFilePath = path.join(__dirname, '../../toolLib/downloads/lib/downloadRules.json');
const comparedFolderNameList = ['mappingLayers', 'hubCards'];

const { values } = commandLineParser.getParameters();
const valueOf = (name) => (values[name] || [])[0];
const say = (text) => process.stdout.write(`${text}\n`);

const filePathListOf = (folderPath) =>
	fs.readdirSync(folderPath, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filePathListOf(path.join(folderPath, entry.name)) : [path.join(folderPath, entry.name)]));

// The old renderer's name stands where the new one's does; nothing else is touched.
const renderedByPattern = /("renderedBy\\":\\")([^\\]*)(\\")/;
const withRenderedBySetAside = (text) => text.split('\n').map((line) => (line.startsWith('#rendering_of: ') ? line.replace(renderedByPattern, '$1RENDERED-BY$3') : line)).join('\n');

const firstDifferenceOf = (oldText, newText) => {
	const oldLineList = oldText.split('\n');
	const newLineList = newText.split('\n');
	const lineIndex = oldLineList.findIndex((line, index) => line !== newLineList[index]);
	const at = lineIndex === -1 ? oldLineList.length : lineIndex;
	return `line ${at + 1} of ${oldLineList.length} old / ${newLineList.length} new\n      old: ${String(oldLineList[at]).slice(0, 300)}\n      new: ${String(newLineList[at]).slice(0, 300)}`;
};

const missingName = ['databaseFilePath', 'publishedAddressFilePath', 'manifestId', 'oldFolder'].find((name) => !valueOf(name));
if (missingName) {
	say(`comparePublications: --${missingName} is required`);
	process.exit(1);
}

readRules({ rulesFilePath }, (rulesErr, { rules } = {}) => {
	if (rulesErr) {
		say(rulesErr);
		process.exit(1);
	}
	openStores({ databaseFilePath: valueOf('databaseFilePath'), publishedAddressFilePath: valueOf('publishedAddressFilePath') }, (openErr, stores) => {
		if (openErr) {
			say(openErr);
			process.exit(1);
		}
		renderPublications({ stores, manifestId: valueOf('manifestId'), downloadRules: rules }, (renderErr, rendered) => {
			stores.close();
			if (renderErr) {
				say(renderErr);
				process.exit(1);
			}
			const oldFolder = valueOf('oldFolder');
			const writeFolder = valueOf('writeFolder');
			const newTextByPath = new Map(rendered.fileList.map(({ relativePath, contentText }) => [relativePath, contentText]));
			const oldPathList = comparedFolderNameList.flatMap((folderName) => filePathListOf(path.join(oldFolder, folderName)).map((filePath) => path.relative(oldFolder, filePath)));
			const countByVerdict = {};
			const count = (verdict) => (countByVerdict[verdict] = (countByVerdict[verdict] || 0) + 1);
			[...new Set([...oldPathList, ...newTextByPath.keys()])].sort().forEach((relativePath) => {
				const newText = newTextByPath.get(relativePath);
				if (newText === undefined) {
					say(`ONLY OLD   ${relativePath}`);
					return count('only old');
				}
				if (!oldPathList.includes(relativePath)) {
					say(`ONLY NEW   ${relativePath}`);
					return count('only new');
				}
				const oldText = fs.readFileSync(path.join(oldFolder, relativePath), 'utf8');
				if (oldText === newText) {
					return count('same bytes');
				}
				if (withRenderedBySetAside(oldText) === withRenderedBySetAside(newText)) {
					return count('same but for renderedBy');
				}
				say(`DIFFERENT  ${relativePath}: ${firstDifferenceOf(withRenderedBySetAside(oldText), withRenderedBySetAside(newText))}`);
				return count('different');
			});
			if (writeFolder) {
				rendered.fileList.forEach(({ relativePath, contentText }) => {
					fs.mkdirSync(path.dirname(path.join(writeFolder, relativePath)), { recursive: true });
					fs.writeFileSync(path.join(writeFolder, relativePath), contentText);
				});
				say(`wrote ${rendered.fileList.length} files under ${writeFolder}`);
			}
			say(`renderedBy set aside in rendering_of: "${renderedBy}"`);
			say(`${rendered.fileList.length} files rendered; ${JSON.stringify(countByVerdict)}`);
			process.exit(countByVerdict.different || countByVerdict['only old'] || countByVerdict['only new'] ? 1 : 0);
		});
	});
});
