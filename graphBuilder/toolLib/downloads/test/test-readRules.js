'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { readRules } = require('../lib/readRules');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const realRulesFilePath = path.join(__dirname, '..', 'lib', 'downloadRules.json');
const realRules = JSON.parse(fs.readFileSync(realRulesFilePath, 'utf8'));
const scratchFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'readRules-'));

const taskList = new taskListPlus();
const addCase = ({ caseName, change, text }, check) => {
	taskList.push((args, next) => {
		const rulesFilePath = path.join(scratchFolder, `${caseName}.json`);
		const changedRules = JSON.parse(JSON.stringify(realRules));
		if (change) {
			change(changedRules);
		}
		fs.writeFileSync(rulesFilePath, text === undefined ? JSON.stringify(changedRules) : text);
		readRules({ rulesFilePath }, (err) => {
			check(err);
			next('', args);
		});
	});
};

taskList.push((args, next) => {
	readRules({ rulesFilePath: realRulesFilePath }, (err, { rules, rulesFileSha256 } = {}) => {
		checkEqual('the real rules are sound', err, '');
		checkEqual(
			'their sha256 is of the raw bytes',
			rulesFileSha256,
			crypto.createHash('sha256').update(fs.readFileSync(realRulesFilePath)).digest('hex')
		);
		checkEqual('nine standards are held', rules.licenceHoldList.length, 9);
		next('', args);
	});
});

addCase({ caseName: 'notJson', text: '{ not json' }, (err) => checkIncludes('text that is not JSON', err, 'is not JSON'));
addCase({ caseName: 'noHolds', change: (rules) => delete rules.licenceHoldList }, (err) =>
	checkIncludes('a list that is missing', err, 'licenceHoldList is not a list')
);
addCase({ caseName: 'heldNobody', change: (rules) => rules.licenceHoldList.push({ ...rules.licenceHoldList[0], standardKey: 'nobody' }) }, (err) =>
	checkIncludes('a hold on a standard nobody offers', err, 'the hold on nobody names a standard nobody offers')
);
addCase({ caseName: 'heldTwice', change: (rules) => rules.licenceHoldList.push(rules.licenceHoldList[0]) }, (err) =>
	checkIncludes('a hold twice', err, `${realRules.licenceHoldList[0].standardKey} is held twice`)
);
addCase({ caseName: 'oddFacet', change: (rules) => (rules.licenceHoldList[0].facetList = ['source', 'poster']) }, (err) =>
	checkIncludes('a facet nobody knows', err, 'must name some of source, graph')
);
addCase({ caseName: 'noFacet', change: (rules) => (rules.licenceHoldList[0].facetList = []) }, (err) =>
	checkIncludes('a hold that holds nothing', err, 'must name some of source, graph')
);
addCase({ caseName: 'oddKind', change: (rules) => (rules.offeredStandardList[0].graphFacetKind = 'poster') }, (err) =>
	checkIncludes('a graph kind nobody knows', err, "graphFacetKind 'poster'")
);
addCase({ caseName: 'offeredTwice', change: (rules) => rules.offeredStandardList.push(rules.offeredStandardList[0]) }, (err) =>
	checkIncludes('a standard offered twice', err, 'is offered twice')
);
addCase({ caseName: 'noLabelProperty', change: (rules) => delete rules.offeredStandardList[0].subjectLabelPropertyName }, (err) =>
	checkIncludes('a standard with no subject label property, not even null', err, 'has no subjectLabelPropertyName')
);
addCase({ caseName: 'noSum', change: (rules) => (rules.licenceNoticeList.find(({ agreementRelativePath }) => agreementRelativePath).agreementSha256 = '') }, (err) =>
	checkIncludes('an agreement without its sum', err, 'has no sha256')
);

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(scratchFolder, { recursive: true });
	finish(err);
});
