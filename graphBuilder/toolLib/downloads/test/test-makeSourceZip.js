'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { makeSourceZip } = require('../lib/makeSourceZip');
const { makeMadeUpPlugins } = require('./lib/madeUpPlugins');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const { settings, rules, agreementText, removeAll } = makeMadeUpPlugins();
const graphFacts = { graphName: 'DEV_test', graphContractSha256: 'c0ffee', generatedDate: '2026-12-16' };

const taskList = new taskListPlus();
const addCase = ({ standard, layerList = [], caseRules = rules, graphUnavailableReason = '' }, check) => {
	taskList.push((args, next) => {
		makeSourceZip(
			{ settings, rules: caseRules, standard, layerList, graphFacts, comparisonLimitText: 'what it compares', graphUnavailableReason },
			(err, made = {}) => {
				check(err, made, (made.zipEntryList || []).map(({ entryPath }) => entryPath).sort());
				next('', args);
			}
		);
	});
};

const pets = { standardKey: 'madeUpPets', snapshotKey: '01', standardName: 'Pets', standardFamily: 'Pets', version: '1.0' };
const farms = { standardKey: 'madeUpFarms', snapshotKey: '01', standardName: 'Farms', standardFamily: 'Farms', version: '2.0' };
const fleas = { layerKey: 'fleas', snapshotKey: '01' };

addCase({ standard: pets, layerList: [fleas] }, (err, made, entryPathList) => {
	checkEqual('a standard with a layer and a notice is made', err, '');
	checkEqual('every entry, in its place', entryPathList, [
		...['NOTICE.txt', 'README_DOWNLOAD.md', 'licence/agreement.txt'],
		...['source/README_PROVENANCE.md', 'source/SHA256SUMS', 'source/layers/fleas/LICENSE', 'source/layers/fleas/SHA256SUMS'],
		...['source/layers/fleas/fleas.tsv', 'source/layers/fleas/standardSourceLocation', 'source/more/dogs.json', 'source/pets.json'],
		'source/standardSourceLocation',
	]);
	const agreementEntry = made.zipEntryList.find(({ entryPath }) => entryPath === 'licence/agreement.txt');
	checkEqual('the agreement as it is', agreementEntry.contentBuffer.toString(), agreementText);
	checkIncludes('the layer has its section', made.readmeText, '### `source/layers/fleas/` — the snapshot of the fleas layer');
	checkIncludes('what was left out, and why', made.readmeText, '- Left out: `licence/SHA256SUMS`, `licence/agreement.txt` (the agreement, which travels at the top).');
	checkIncludes('the README says why there is a notice', made.readmeText, '## Licence notices');
	checkEqual('the zip is made', made.zipBuffer.length > 0, true);
});

addCase({ standard: farms }, (err, made, entryPathList) => {
	checkEqual('a notice with no agreement', err, '');
	checkEqual('gives NOTICE.txt and nothing beside it', entryPathList.filter((entryPath) => !entryPath.startsWith('source/')), ['NOTICE.txt', 'README_DOWNLOAD.md']);
	checkEqual(
		'whose words are the rules',
		made.zipEntryList.find(({ entryPath }) => entryPath === 'NOTICE.txt').contentBuffer.toString(),
		'Farm Licence: notices every copy of this download carries\n\nFarm notice, as each file says.\n\nPermission on record: a test\n'
	);
});

addCase({ standard: farms, graphUnavailableReason: 'Withheld for a test.' }, (err, made) => {
	checkIncludes('a withheld graph is said to be withheld', made.readmeText, 'There is no graph download for this standard: Withheld for a test.');
	checkEqual('and its comparison is not quoted', made.readmeText.includes('what it compares'), false);
});

addCase({ standard: pets, layerList: [{ layerKey: 'fleas', snapshotKey: '09' }] }, (err) => {
	checkIncludes('a layer whose snapshot is not there', err, 'no folder standardLib/madeUpPets/layers/fleas/sourceFiles/09');
});

const wrongAgreementRules = JSON.parse(JSON.stringify(rules));
wrongAgreementRules.licenceNoticeList[0].agreementSha256 = '0'.repeat(64);
addCase({ standard: pets, caseRules: wrongAgreementRules }, (err) => {
	checkIncludes('an agreement that is not the one the rules name', err, 'is not the file the rules name by its sha256');
});

pipeRunner(taskList.getList(), {}, (err) => {
	removeAll();
	finish(err);
});
