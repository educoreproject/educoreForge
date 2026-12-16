'use strict';

// The whole run on made-up standards: the folder, downloads.json, the licence holds (gate D5) and the same bytes twice (D6).

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { makeDownloads } = require('../lib/makeDownloads');
const { makeMadeUpPlugins } = require('./lib/madeUpPlugins');
const { makeMadeUpPromotion, secretMarkerText } = require('./lib/madeUpPromotion');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const statusList = [];
process.global = { xLog: { status: (text) => statusList.push(text), error: () => {} } };

const { settings: pluginSettings, rules, removeAll } = makeMadeUpPlugins();
const workFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'makeDownloads-'));
const promotionResultFolder = path.join(workFolder, 'promotionResults');
const rulesFilePathOf = (caseRules, fileName) => {
	const rulesFilePath = path.join(workFolder, fileName);
	fs.writeFileSync(rulesFilePath, `${JSON.stringify({ comment: 'made up', ...caseRules }, null, '\t')}\n`);
	return rulesFilePath;
};
const rulesFilePath = rulesFilePathOf(rules, 'rules.json');
const settingsFor = (downloadFolderName) => {
	fs.mkdirSync(path.join(workFolder, downloadFolderName), { recursive: true });
	return { ...pluginSettings, promotion: { promotionResultFolder }, downloads: { downloadFolder: path.join(workFolder, downloadFolderName) } };
};

// Every byte of a folder, and of every file inside its zips.
const allBytesOf = (folderPath) =>
	fs
		.readdirSync(folderPath)
		.sort()
		.map((fileName) => {
			const filePath = path.join(folderPath, fileName);
			const fileText = fs.readFileSync(filePath, 'latin1');
			return fileName.endsWith('.zip') ? `${fileText}${execFileSync('unzip', ['-p', filePath]).toString('latin1')}` : fileText;
		})
		.join('');

// The manifest of a made-up graph is not published, so the run makes no mapping layers and no hub cards, and says so.
// They are tested on their own (test-renderPublications.js); here nothing else of the store is opened.
const askedManifestIdList = [];
const unpublishedStores = {
	readManifestPublication: ({ manifestId }, callback) => {
		askedManifestIdList.push(manifestId);
		callback('', { publicLabel: null });
	},
};

const taskList = new taskListPlus();
const addRun = ({ downloadFolderName, graphName = 'DEMO_madeUp', caseRulesFilePath = rulesFilePath }, check) => {
	taskList.push((args, next) => {
		const settings = settingsFor(downloadFolderName);
		makeDownloads({ settings, stores: unpublishedStores, rulesFilePath: caseRulesFilePath, graphName }, (err, made = {}) => {
			check(err, made, path.join(settings.downloads.downloadFolder, graphName));
			next('', args);
		});
	});
};

taskList.push((args, next) => makeMadeUpPromotion({ promotionResultFolder, graphName: 'DEMO_madeUp' }, (err) => next(err, args)));

// --------------------------------------------------
// THE FOLDER

addRun({ downloadFolderName: 'first' }, (err, made, folderPath) => {
	checkEqual('a promoted graph gets its downloads', err, '');
	checkEqual('every file, and nothing for the held standard', fs.readdirSync(folderPath).sort(), [
		...['downloads.json', 'madeUpFarms-graph.zip', 'madeUpFarms-source.zip', 'madeUpPets-graph.zip', 'madeUpPets-source.zip'],
	]);
	checkEqual('nothing left beside it', fs.readdirSync(path.dirname(folderPath)), ['DEMO_madeUp']);
	checkEqual('the run says what it held', made.withheldList, ['madeUpSecrets-graph', 'madeUpSecrets-source']);
	checkIncludes('and prints the rules\' sha256', statusList.join('\n'), `sha256 ${made.rulesFileSha256}`);
	checkEqual('it asks whether the promoted manifest is published', askedManifestIdList, ['madeUpManifest']);
	checkIncludes('and says the layers and cards were not made', statusList.join('\n'), 'not made, because manifest madeUpManifest is not published');
	checkEqual('and counts none', [made.publicLabel, made.publicationFileCount], [null, 0]);
	const manifest = JSON.parse(fs.readFileSync(path.join(folderPath, 'downloads.json'), 'utf8'));
	checkEqual('the old format\'s head', { ...manifest, entryList: manifest.entryList.length }, {
		...{ manifestFormat: 'educoreStandardDownloads/2', graphName: 'DEMO_madeUp', graphContractSha256: 'c0ffee' },
		...{ generatedAt: '2026-12-16', entryList: 6 },
	});
	const petsGraph = manifest.entryList.find(({ downloadId }) => downloadId === 'madeUpPets-graph');
	const zipBuffer = fs.readFileSync(path.join(folderPath, 'madeUpPets-graph.zip'));
	checkEqual('an offered entry, every field in the old order', petsGraph, {
		...{ downloadId: 'madeUpPets-graph', family: 'PetFamily', group: 'Pets', standardKey: 'madeUpPets', standardName: 'Pets', version: '1.0' },
		...{ facet: 'graph', fileName: 'madeUpPets-graph.zip', byteSize: zipBuffer.length },
		sha256: require('crypto').createHash('sha256').update(zipBuffer).digest('hex'),
		roundTrip: { inventedTotal: 0, lostTotal: 0, contentGapTotal: 0, explicitlyOmittedTotal: 0, roundTripClean: true },
		description: 'Written back out of the graph (experimental), with validation files: Made-up pets',
		...{ available: true, unavailableReason: null },
		...{ sourceUrl: 'https://example.org/pets.json', sourceUrlRelation: 'downloadedFrom', sourceUrlRelationText: 'Downloaded from' },
		...{ sourceUrlPage: null, sourceUrlNote: null },
	});
	checkEqual('the order of the keys too', Object.keys(petsGraph).join(','), [
		...['downloadId', 'family', 'group', 'standardKey', 'standardName', 'version', 'facet', 'fileName', 'byteSize', 'sha256', 'roundTrip'],
		...['description', 'available', 'unavailableReason', 'sourceUrl', 'sourceUrlRelation', 'sourceUrlRelationText', 'sourceUrlPage', 'sourceUrlNote'],
	].join(','));
	const secretsSource = manifest.entryList.find(({ downloadId }) => downloadId === 'madeUpSecrets-source');
	checkEqual('a held entry has a reason and no file', [secretsSource.available, secretsSource.fileName, secretsSource.unavailableReason], [false, null, 'Withheld: made up.']);
	const secretsGraph = manifest.entryList.find(({ downloadId }) => downloadId === 'madeUpSecrets-graph');
	checkEqual('a held graph still shows its round trip', secretsGraph.roundTrip.roundTripClean, true);
	checkEqual('the source has no round trip', manifest.entryList.find(({ downloadId }) => downloadId === 'madeUpPets-source').roundTrip, null);
	checkEqual('D5: no byte of the held standard, in any file or zip', allBytesOf(folderPath).includes(secretMarkerText), false);
});

// --------------------------------------------------
// D6: TWICE, THE SAME BYTES

addRun({ downloadFolderName: 'second' }, (err, made, folderPath) => {
	const firstPath = path.join(workFolder, 'first', 'DEMO_madeUp');
	checkEqual('D6: a second run gives the same bytes', allBytesOf(folderPath) === allBytesOf(firstPath), true);
});

addRun({ downloadFolderName: 'first' }, (err) => {
	checkIncludes('a folder already there is refused', err, 'is there already; move it away first');
});

// --------------------------------------------------
// D5, SEEN FAILING: THE SAME RUN WITHOUT THE HOLD

const unheldRulesFilePath = rulesFilePathOf({ ...rules, licenceHoldList: [] }, 'unheldRules.json');
addRun({ downloadFolderName: 'unheld', caseRulesFilePath: unheldRulesFilePath }, (err, made, folderPath) => {
	checkEqual('without the hold, the run is made', err, '');
	checkEqual('and the secret is in it: the D5 check can see it', allBytesOf(folderPath).includes(secretMarkerText), true);
});

// --------------------------------------------------
// WHAT IS REFUSED

const unruledRulesFilePath = rulesFilePathOf(
	{
		...rules,
		offeredStandardList: rules.offeredStandardList.filter(({ standardKey }) => standardKey !== 'madeUpFarms'),
		licenceNoticeList: rules.licenceNoticeList.filter(({ standardKey }) => standardKey !== 'madeUpFarms'),
	},
	'unruledRules.json'
);
addRun({ downloadFolderName: 'unruled', caseRulesFilePath: unruledRulesFilePath }, (err, made, folderPath) => {
	checkIncludes('a graph standard with no row stops the run', err, 'madeUpFarms is in the graph and has no row in the rules');
	checkEqual('and nothing is written', fs.readdirSync(path.dirname(folderPath)), []);
});

const noLayerRulesFilePath = rulesFilePathOf(
	{ ...rules, offeredStandardList: rules.offeredStandardList.map((row) => ({ ...row, layerKeyList: [] })) },
	'noLayerRules.json'
);
addRun({ downloadFolderName: 'noLayer', caseRulesFilePath: noLayerRulesFilePath }, (err) => {
	checkIncludes('a layer the rules do not name stops the run', err, 'madeUpPets: the rules name the layers [] and the graph has [fleas]');
});

addRun({ downloadFolderName: 'noGraph', graphName: 'DEMO_nobody' }, (err) => {
	checkIncludes('a graph with no promotion is refused', err, 'DEMO_nobody has no promotion result');
});

taskList.push((args, next) => makeMadeUpPromotion({ promotionResultFolder, graphName: 'DEMO_undated', checkChange: { finishedAt: undefined } }, (err) => next(err, args)));
addRun({ downloadFolderName: 'undated', graphName: 'DEMO_undated' }, (err) => {
	checkIncludes('a check file with no date is refused', err, 'has no finishedAt');
});

pipeRunner(taskList.getList(), {}, (err) => {
	removeAll();
	fs.rmSync(workFolder, { recursive: true });
	finish(err);
});
