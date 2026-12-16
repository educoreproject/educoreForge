'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { readOldGold } = require('../lib/readOldGold');
const nothingMissing = require('../lib/checks/nothingMissing');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const promotionResultFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'nothingMissing-'));
const settings = { promotion: { promotionResultFolder } };

fs.mkdirSync(path.join(promotionResultFolder, 'GOLD_old'));
fs.writeFileSync(
	path.join(promotionResultFolder, 'GOLD_old', 'promotionCheck.json'),
	JSON.stringify({
		graphName: 'GOLD_old',
		standardNameList: ['Pets', 'Farms'],
		hubNameList: ['Barn'],
		memberList: [
			{ subject: 'pets@1_base', schemaBlockRefId: 'p1' },
			{ subject: 'farms@1_base', schemaBlockRefId: 'f1' },
		],
	})
);

const graphFacts = {
	standardRootList: [{ sourceName: 'Pets', standardKey: 'pets' }],
	hubNameList: ['Barn'],
	memberList: [
		{ subject: 'pets@1_base', schemaBlockRefId: 'p2' },
		{ subject: 'pets@1_rel', schemaBlockRefId: 'r1', requiredSchemaBlockRefIdList: ['p2'] },
	],
	forgeCensus: { verdict: 'pass' },
};

const taskList = new taskListPlus();
const addCase = (request, check) => {
	taskList.push((args, next) => {
		const { replacesGraphName = 'GOLD_old', ...others } = request;
		readOldGold({ settings, replacesGraphName }, (err, result) => {
			if (err) {
				check(err);
				next('', args);
				return;
			}
			nothingMissing({ graphFacts, leftOutList: [], listPlugins: () => ['pets'], ...result, ...others }, (checkErr, answer) => {
				check(checkErr, answer);
				next('', args);
			});
		});
	});
};

addCase({}, (err, answer) => {
	checkEqual('a standard of the old gold is missing', answer.reasonList, ['the standard Farms is in GOLD_old and not here']);
	checkEqual('the blocks that are others', answer.changedMemberList, [
		{ subject: 'pets@1_base', schemaBlockRefId: 'p2', oldSchemaBlockRefId: 'p1' },
		{ subject: 'pets@1_rel', schemaBlockRefId: 'r1', oldSchemaBlockRefId: null },
		{ subject: 'farms@1_base', schemaBlockRefId: null, oldSchemaBlockRefId: 'f1' },
	]);
});
addCase({ leftOutList: ['Farms'] }, (err, answer) => {
	checkEqual('left out on purpose', [answer.reasonList, answer.noteList], [[], []]);
});
addCase({ leftOutList: ['Farms', 'Pets'] }, (err, answer) => {
	checkEqual('left out, and here after all', answer.reasonList, ['Pets is in leftOutList, and it is here']);
});
addCase({ leftOutList: ['Farms'], graphFacts: { ...graphFacts, hubNameList: [] } }, (err, answer) => {
	checkEqual('a hub is missing', answer.reasonList, ['the hub Barn is in GOLD_old and not here']);
});
addCase({ replacesGraphName: 'none' }, (err, answer) => {
	checkEqual('with no old gold', [answer.reasonList, answer.noteList.length, answer.changedMemberList], [[], 1, []]);
});
addCase({ replacesGraphName: 'none', listPlugins: () => ['farms', 'pets', 'zoos'] }, (err, answer) => {
	checkEqual('with no old gold, every standard', answer.reasonList, ["a gold has every standard, and 2 aren't here: farms, zoos"]);
});
addCase({ replacesGraphName: 'GOLD_gone' }, (err) => {
	checkIncludes('an old gold without its folder', err, "what GOLD_gone held isn't known");
});

const [, relationship] = graphFacts.memberList;
addCase({ replacesGraphName: 'none', graphFacts: { ...graphFacts, memberList: [relationship] } }, (err, answer) => {
	checkEqual('a block that another needs', answer.reasonList, ["pets@1_rel needs the block p2, which isn't here"]);
});
const forgeCensus = { verdict: 'passWithAllowedLoss', detail: '3 edges were left out' };
addCase({ replacesGraphName: 'none', graphFacts: { ...graphFacts, forgeCensus } }, (err, answer) => {
	checkIncludes('links were left out', answer.reasonList.join(), '3 edges were left out');
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(promotionResultFolder, { recursive: true });
	finish(err);
});
