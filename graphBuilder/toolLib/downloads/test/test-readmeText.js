'use strict';

const { sourceReadmeText, noticeTexts } = require('../lib/readmeText');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

// The old tool's words were compared with these, file for file, by devTools/benchTests/compareSourceZip.js: they differ
// only where the change is meant. Here the words are checked on made-up facts.

const facts = {
	...{ standardName: 'Pets', standardFamily: 'Pets', version: '1.0', standardKey: 'madeUpPets', descriptionText: 'Made-up pets', groupName: 'Pets' },
	...{ graphName: 'DEV_test', graphContractSha256: 'c0ffee', generatedDate: '2026-12-16' },
	...{ snapshotFolderText: 'standardLib/madeUpPets/sourceFiles/01', sumsFileSha256: 'abc' },
	sourceUrlRecord: { sourceUrl: null },
	notRecordedText: 'Not recorded.',
	snapshotReportList: [
		{
			zipPathPrefix: 'source',
			layerKey: '',
			verifiedPathList: ['pets.json', 'standardSourceLocation'],
			companionPathList: ['SHA256SUMS'],
			excludedPathList: [
				{ relativePath: 'a/x', reasonText: 'one reason' },
				{ relativePath: 'a/y', reasonText: 'one reason' },
				{ relativePath: 'b', reasonText: 'another' },
			],
		},
	],
	graphUnavailableReason: '',
	comparisonLimitText: 'what it compares',
	noticeReadmeText: '',
};

const expectedText = [
	'# Pets — source, as the forge ingested it',
	'',
	'Made-up pets. Family Pets, group Pets, version 1.0, standardKey `madeUpPets`.',
	'',
	'- Graph: `DEV_test`',
	'- Graph contract sha256: `c0ffee`',
	'- Generated: 2026-12-16',
	'- Source snapshot: standardLib/madeUpPets/sourceFiles/01 (its SHA256SUMS file has sha256 `abc`)',
	'- Where this came from: Not recorded.',
	'',
	'## What this zip is',
	'',
	"The source of this standard exactly as educoreForge's forge ingested it: the bytes of the pinned snapshot, unaltered. Before packaging, every file listed in the snapshot's own `SHA256SUMS` was checked against its sum; a mismatch would have stopped the packaging.",
	'',
	"### `source/` — the standard's snapshot",
	'',
	'- 2 file(s) checked against `SHA256SUMS`.',
	'- Shipped beside them, not covered by the sums: `SHA256SUMS`.',
	'- Left out: `a/x`, `a/y` (one reason).',
	'- Left out: `b` (another).',
	'',
	'## Comparing it with the graph',
	'',
	'The graph download for this standard holds the standard written back out of `DEV_test`, with the validation files. The round trip compares the two as statement sets, not as files. When it is clean (invented 0 and lost 0), the source and the graph download are **semantically equal**: within what the round trip models, they make the same statements. That is not a claim of byte-for-byte equality: a change that alters no modelled statement cannot be seen by this comparison.',
	'',
	'What the round trip models, in its own words:',
	'',
	'> what it compares',
	'',
].join('\n');

sourceReadmeText(facts, (err, { readmeText } = {}) => {
	checkEqual('the README is written', err, '');
	checkEqual('word for word', readmeText, expectedText);
});

sourceReadmeText(
	{
		...facts,
		sourceUrlRecord: {
			...{ sourceUrl: 'https://example.org/a.zip', sourceUrlRelationText: 'Published on' },
			...{ sourceUrlPage: 'https://example.org/page', sourceUrlNote: 'one zip serves two standards' },
		},
	},
	(err, { readmeText } = {}) => {
		checkIncludes(
			'a recorded address, with its page and note',
			readmeText,
			'- Where this came from: Published on <https://example.org/a.zip> (linked from <https://example.org/page>). Note: one zip serves two standards'
		);
	}
);

sourceReadmeText({ ...facts, version: undefined }, (err) => {
	checkIncludes('a fact the wording needs and the run lacks', err, 'the wording needs version');
});

sourceReadmeText({ ...facts, graphContractSha256: undefined }, (err) => {
	checkIncludes('a name with a digit in it is a name too', err, 'the wording needs graphContractSha256');
});

const notice = { licenceName: 'L', requiredNoticeTextList: ['one', 'two'], permissionRecordText: 'p' };
noticeTexts({ notice, agreementEntryPath: 'licence/a.pdf' }, (err, { noticeFileText, noticeReadmeText } = {}) => {
	checkEqual(
		'the notice file',
		noticeFileText,
		'L: notices every copy of this download carries\n\none\ntwo\n\nA copy of the agreement: licence/a.pdf\n\nPermission on record: p\n'
	);
	checkEqual(
		'and its README section',
		noticeReadmeText,
		'\n## Licence notices\n\nThis download is offered under the L. `NOTICE.txt` carries its required notices verbatim and the permission on record; `licence/a.pdf` is a copy of the agreement.\n'
	);
});

finish();
