'use strict';

// Is the new graph download of one standard what the old one said? Gate D3. It opens no graph and no database.
//
//     node devTools/benchTests/compareGraphZip.js --standardKey=ctdlasn --oldFolder=PATH --newFolder=PATH
//
// Both folders hold <standardKey>-graph.zip: oldFolder one the old tool wrote, such as
// dataStores/downloadArtifacts/GOLD_261030_useCases; newFolder one -makeDownloads wrote. Both are only read. It prints:
//   - the statement listing: statements in both, only old, only new, and lines whose statement differs (same key);
//   - each rebuilt file under graph/: the same bytes, changed (with the first differing line), gone or new;
//   - the verdict totals of each (the verdicts' shapes differ, so only the totals are set side by side);
//   - the entries of each zip that the other has not.
// A listing line of either shape is read: {statementKey, statement:{...}} or promotion's {statementKey, ...}.

const commandLineParser = require('qtools-parse-command-line');
const { execFileSync } = require('child_process');

const { values } = commandLineParser.getParameters();
const [standardKey] = values.standardKey || [];
const [oldFolder] = values.oldFolder || [];
const [newFolder] = values.newFolder || [];

const listingEntryPath = 'graph/statementListing.jsonl';
const verdictEntryPath = 'validation/thisGraph/roundTripVerdict.json';
const totalNameList = ['inventedTotal', 'lostTotal', 'explicitlyOmittedTotal', 'roundTripClean', 'graphStatementCount'];

const say = (text) => process.stdout.write(`${text}\n`);

const zipPathOf = (folderPath) => `${folderPath}/${standardKey}-graph.zip`;
const entryListOf = (zipPath) => execFileSync('zipinfo', ['-1', zipPath], { maxBuffer: 1 << 26 }).toString('utf8').split('\n').filter(Boolean);
const entryBufferOf = (zipPath, entryPath) => execFileSync('unzip', ['-p', zipPath, entryPath], { maxBuffer: 1 << 30 });

// statementKey -> the statement as canonical JSON, whatever the line's shape.
const statementByKeyOf = (listingText) => {
	const canonical = (thing) =>
		thing && typeof thing === 'object' && !Array.isArray(thing)
			? `{${Object.keys(thing).sort().map((name) => `${JSON.stringify(name)}:${canonical(thing[name])}`).join(',')}}`
			: Array.isArray(thing) ? `[${thing.map(canonical).join(',')}]` : JSON.stringify(thing);
	return new Map(
		listingText
			.split('\n')
			.filter(Boolean)
			.map((line) => {
				const { statementKey, statement, ...rest } = JSON.parse(line);
				return [statementKey, canonical(statement !== undefined && Object.keys(rest).length === 0 ? statement : rest)];
			})
	);
};

const compareListing = ({ oldZipPath, newZipPath }) => {
	const oldByKey = statementByKeyOf(entryBufferOf(oldZipPath, listingEntryPath).toString('utf8'));
	const newByKey = statementByKeyOf(entryBufferOf(newZipPath, listingEntryPath).toString('utf8'));
	const onlyOldList = [...oldByKey.keys()].filter((statementKey) => !newByKey.has(statementKey));
	const onlyNewList = [...newByKey.keys()].filter((statementKey) => !oldByKey.has(statementKey));
	const differList = [...oldByKey.keys()].filter((statementKey) => newByKey.has(statementKey) && newByKey.get(statementKey) !== oldByKey.get(statementKey));
	const sameCount = oldByKey.size - onlyOldList.length - differList.length;
	say(`${standardKey} D3 listing: ${sameCount} statements the same, ${onlyOldList.length} only old, ${onlyNewList.length} only new, ${differList.length} differ (old ${oldByKey.size}, new ${newByKey.size})`);
	[['only old', onlyOldList], ['only new', onlyNewList], ['differs', differList]].forEach(([label, keyList]) =>
		keyList.slice(0, 5).forEach((statementKey) => say(`  ${label}: ${statementKey.slice(0, 160)}`))
	);
	const newLineList = entryBufferOf(newZipPath, listingEntryPath).toString('utf8').split('\n').filter(Boolean);
	const oldShapeCount = newLineList.filter((line) => Object.keys(JSON.parse(line)).join(',') === 'statementKey,statement').length;
	say(`  new lines in the old shape {statementKey, statement}: ${oldShapeCount} of ${newLineList.length}`);
};

const compareRebuilt = ({ oldZipPath, newZipPath, oldEntryList, newEntryList }) => {
	const graphFileOf = (entryList) => entryList.filter((entryPath) => entryPath.startsWith('graph/'));
	const oldFileList = graphFileOf(oldEntryList);
	const newFileList = graphFileOf(newEntryList);
	oldFileList.forEach((entryPath) => {
		if (!newFileList.includes(entryPath)) {
			say(`  gone    ${entryPath}`);
			return;
		}
		const oldBuffer = entryBufferOf(oldZipPath, entryPath);
		const newBuffer = entryBufferOf(newZipPath, entryPath);
		if (oldBuffer.equals(newBuffer)) {
			say(`  same    ${entryPath} (${oldBuffer.length} bytes)`);
			return;
		}
		const oldLineList = oldBuffer.toString('utf8').split('\n');
		const newLineList = newBuffer.toString('utf8').split('\n');
		const firstIndex = oldLineList.findIndex((line, index) => line !== newLineList[index]);
		say(`  changed ${entryPath} (${oldBuffer.length} old bytes, ${newBuffer.length} new; first at line ${firstIndex + 1})`);
		say(`     old: ${(oldLineList[firstIndex] || '').slice(0, 200)}`);
		say(`     new: ${(newLineList[firstIndex] || '').slice(0, 200)}`);
	});
	newFileList.filter((entryPath) => !oldFileList.includes(entryPath)).forEach((entryPath) => say(`  new     ${entryPath}`));
};

const totalsOf = (zipPath) => {
	const verdict = JSON.parse(entryBufferOf(zipPath, verdictEntryPath).toString('utf8'));
	return totalNameList.map((totalName) => `${totalName} ${verdict[totalName]}`).join(', ');
};

if (!standardKey || !oldFolder || !newFolder) {
	say('compareGraphZip: give --standardKey, --oldFolder and --newFolder');
	process.exitCode = 1;
} else {
	const oldZipPath = zipPathOf(oldFolder);
	const newZipPath = zipPathOf(newFolder);
	const oldEntryList = entryListOf(oldZipPath);
	const newEntryList = entryListOf(newZipPath);
	if (newEntryList.includes(listingEntryPath)) {
		compareListing({ oldZipPath, newZipPath });
	} else {
		say(`${standardKey} D3 rebuilt files:`);
		compareRebuilt({ oldZipPath, newZipPath, oldEntryList, newEntryList });
	}
	say(`  old verdict: ${totalsOf(oldZipPath)}`);
	say(`  new verdict: ${totalsOf(newZipPath)}`);
	say(`  entries only old: ${oldEntryList.filter((entryPath) => !newEntryList.includes(entryPath)).join(', ') || 'none'}`);
	say(`  entries only new: ${newEntryList.filter((entryPath) => !oldEntryList.includes(entryPath)).join(', ') || 'none'}`);
}
