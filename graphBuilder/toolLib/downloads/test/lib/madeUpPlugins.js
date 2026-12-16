'use strict';

// A folder of made-up standards for the downloads' tests, and rules that offer them. No test names a real standard.
//
//     makeMadeUpPlugins()  ->  { pluginFolder, settings, rules, agreementText, removeAll }
//
// madeUpPets: one snapshot, a layer called fleas, a licence notice with an agreement file, and a peer folder left out.
// madeUpFarms: one snapshot, a notice with no agreement.
// madeUpSecrets: one snapshot, held back on both facets.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sha256Of = (text) => crypto.createHash('sha256').update(text).digest('hex');

const writeSnapshot = ({ snapshotPath, summedTextByPath, otherTextByPath, sourceLocationText }) => {
	const allTextByPath = { ...summedTextByPath, standardSourceLocation: sourceLocationText, ...otherTextByPath };
	Object.entries(allTextByPath).forEach(([relativePath, fileText]) => {
		fs.mkdirSync(path.dirname(path.join(snapshotPath, relativePath)), { recursive: true });
		fs.writeFileSync(path.join(snapshotPath, relativePath), fileText);
	});
	const sumsText = Object.keys(summedTextByPath)
		.concat('standardSourceLocation')
		.map((relativePath) => `${sha256Of(allTextByPath[relativePath])}  ${relativePath}\n`)
		.join('');
	fs.writeFileSync(path.join(snapshotPath, 'SHA256SUMS'), sumsText);
};

const agreementText = 'The made-up agreement: copies must carry the notice.\n';

const makeMadeUpPlugins = () => {
	const pluginFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'madeUpPlugins-'));
	const snapshotPathOf = (...partList) => path.join(pluginFolder, 'standardLib', ...partList, 'sourceFiles', '01');

	writeSnapshot({
		snapshotPath: snapshotPathOf('madeUpPets'),
		summedTextByPath: { 'pets.json': '{"cat":"meow"}\n', 'more/dogs.json': '{"dog":"woof"}\n' },
		otherTextByPath: {
			'README_PROVENANCE.md': '# made up\n',
			'licence/agreement.txt': agreementText,
			'licence/SHA256SUMS': `${sha256Of(agreementText)}  agreement.txt\n`,
		},
		sourceLocationText: 'version: 1\nsourceUrl: https://example.org/pets.json\nsourceUrlRelation: downloadedFrom\nsourceUrlVerification: made up\n',
	});
	writeSnapshot({
		snapshotPath: snapshotPathOf('madeUpPets', 'layers', 'fleas'),
		summedTextByPath: { 'fleas.tsv': 'flea\tsmall\n' },
		otherTextByPath: { LICENSE: 'made-up licence\n' },
		sourceLocationText: 'version: 1\n',
	});
	writeSnapshot({
		snapshotPath: snapshotPathOf('madeUpFarms'),
		summedTextByPath: { 'farms.ttl': '<a> <b> <c> .\n' },
		otherTextByPath: {},
		sourceLocationText: 'version: 2\n',
	});
	writeSnapshot({
		snapshotPath: snapshotPathOf('madeUpSecrets'),
		summedTextByPath: { 'secrets.json': '{"secretMarker":"MADE-UP-SECRET-BYTES"}\n' },
		otherTextByPath: {},
		sourceLocationText: 'version: 3\n',
	});

	const rules = {
		facetNameList: ['source', 'graph'],
		graphFacetKindList: ['statementListing', 'rebuiltSource'],
		offeredStandardList: [
			{ standardKey: 'madeUpFarms', groupName: 'Farms', graphFacetKind: 'rebuiltSource', layerKeyList: [], subjectLabelPropertyName: null, descriptionText: 'Made-up farms' },
			{ standardKey: 'madeUpPets', groupName: 'Pets', graphFacetKind: 'statementListing', layerKeyList: ['fleas'], subjectLabelPropertyName: 'name', descriptionText: 'Made-up pets' },
			{ standardKey: 'madeUpSecrets', groupName: 'Secrets', graphFacetKind: 'statementListing', layerKeyList: [], subjectLabelPropertyName: null, descriptionText: 'Made-up secrets' },
		],
		licenceHoldList: [
			{ standardKey: 'madeUpSecrets', facetList: ['source', 'graph'], unavailableReason: 'Withheld: made up.', rulingText: 'a test' },
		],
		downloadRulingList: [],
		licenceNoticeList: [
			{
				...{ standardKey: 'madeUpPets', licenceName: 'Made-up Licence', requiredNoticeTextList: ['Copyright made up.', 'Second notice.'] },
				...{ permissionRecordText: 'a test', agreementRelativePath: 'licence/agreement.txt', agreementSha256: sha256Of(agreementText) },
			},
			{
				...{ standardKey: 'madeUpFarms', licenceName: 'Farm Licence', requiredNoticeTextList: ['Farm notice, as each file says.'] },
				...{ permissionRecordText: 'a test', agreementRelativePath: '', agreementSha256: '' },
			},
		],
		snapshotCompanionFileNameList: ['README_PROVENANCE.md', 'SHA256SUMS', 'LICENSE'],
		snapshotExcludedPathList: [{ relativePath: 'licence', reasonText: 'the agreement, which travels at the top' }],
	};

	return {
		pluginFolder,
		settings: { plugins: { extraPluginFolderList: [pluginFolder] } },
		rules,
		agreementText,
		removeAll: () => fs.rmSync(pluginFolder, { recursive: true }),
	};
};

module.exports = { makeMadeUpPlugins };
