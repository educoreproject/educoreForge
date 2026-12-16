'use strict';

const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { sourceReadmeText, noticeTexts } = require('../lib/readmeText');
const { collectSnapshot } = require('../lib/collectSnapshot');
const { notRecordedText } = require('../lib/sourceUrlRecord');
const rules = require('../lib/downloadRules.json');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

// The old tool's README and NOTICE for JEDx (GOLD_261030_useCases). The new words differ from the old in two places only,
// both on purpose: the verdict's field is no longer named, and the snapshot is no longer under forges/.
const sampleFolder = path.join(__dirname, 'samples');
const oldReadmeText = fs.readFileSync(path.join(sampleFolder, 'jedx-source-README_DOWNLOAD.old.md'), 'utf8');
const oldNoticeText = fs.readFileSync(path.join(sampleFolder, 'jedx-source-NOTICE.old.txt'), 'utf8');
const expectedReadmeText = oldReadmeText
	.replace('in its own words (its `semanticValidationLimit`):', 'in its own words:')
	.replace('(forges/jedx/assets/standardSourceData/02/README_PROVENANCE.md)', '(standardLib/jedx/sourceFiles/02/README_PROVENANCE.md)');
const comparisonLimitText = /^> (.*)$/m.exec(oldReadmeText)[1];

const jedxSnapshotPath = path.join(__dirname, '..', '..', '..', 'standardLib', 'jedx', 'sourceFiles', '02');
const jedxRow = rules.offeredStandardList.find(({ standardKey }) => standardKey === 'jedx');
const jedxNotice = rules.licenceNoticeList.find(({ standardKey }) => standardKey === 'jedx');

const factsFor = ({ snapshotReport, noticeReadmeText }) => ({
	...{ standardName: 'JEDx', standardFamily: 'JEDx', version: '1.0.0', standardKey: 'jedx' },
	...{ descriptionText: jedxRow.descriptionText, groupName: jedxRow.groupName },
	...{ graphName: 'GOLD_261030_useCases', generatedDate: '2026-10-30' },
	graphContractSha256: 'f65db22ad18450dade497b56d8298002591dc47bcb9a568500fd2abcf6f2426d',
	snapshotFolderText: 'forges/jedx/assets/standardSourceData/02',
	sumsFileSha256: snapshotReport.sumsFileSha256,
	sourceUrlRecord: { sourceUrl: null },
	notRecordedText,
	snapshotReportList: [{ ...snapshotReport, zipPathPrefix: 'source' }],
	graphUnavailableReason: '',
	comparisonLimitText,
	noticeReadmeText,
});

const taskList = new taskListPlus();

taskList.push((args, next) => {
	collectSnapshot({ snapshotPath: jedxSnapshotPath, zipPathPrefix: 'source', rules }, (err, snapshotReport) => next(err, { ...args, snapshotReport }));
});

taskList.push((args, next) => {
	noticeTexts({ notice: jedxNotice, agreementEntryPath: jedxNotice.agreementRelativePath }, (err, notice) => {
		checkEqual('the notice is the old one, byte for byte', notice.noticeFileText, oldNoticeText);
		next(err, { ...args, notice });
	});
});

taskList.push((args, next) => {
	const { snapshotReport, notice } = args;
	sourceReadmeText(factsFor({ snapshotReport, noticeReadmeText: notice.noticeReadmeText }), (err, { readmeText } = {}) => {
		checkEqual('the README is written', err, '');
		checkEqual('and is the old one, with the two words changed on purpose', readmeText, expectedReadmeText);
		next('', args);
	});
});

taskList.push((args, next) => {
	const facts = { ...factsFor({ snapshotReport: args.snapshotReport, noticeReadmeText: '' }), graphUnavailableReason: 'Withheld for a test.' };
	sourceReadmeText(facts, (err, { readmeText } = {}) => {
		checkIncludes('a withheld graph is said to be withheld', readmeText, 'There is no graph download for this standard: Withheld for a test.');
		checkEqual('and its comparison is not quoted', readmeText.includes(comparisonLimitText), false);
		next(err, args);
	});
});

taskList.push((args, next) => {
	const facts = { ...factsFor({ snapshotReport: args.snapshotReport, noticeReadmeText: '' }), version: undefined };
	sourceReadmeText(facts, (err) => {
		checkIncludes('a fact the wording needs and the run lacks', err, 'the wording needs version');
		next('', args);
	});
});

taskList.push((args, next) => {
	const facts = {
		...factsFor({ snapshotReport: args.snapshotReport, noticeReadmeText: '' }),
		sourceUrlRecord: {
			...{ sourceUrl: 'https://example.org/a.zip', sourceUrlRelationText: 'Published on' },
			...{ sourceUrlPage: 'https://example.org/page', sourceUrlNote: 'one zip serves two standards' },
		},
	};
	sourceReadmeText(facts, (err, { readmeText } = {}) => {
		checkIncludes(
			'a recorded address, with its page and note',
			readmeText,
			'- Where this came from: Published on <https://example.org/a.zip> (linked from <https://example.org/page>). Note: one zip serves two standards'
		);
		next(err, args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => finish(err));
