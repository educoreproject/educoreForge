'use strict';

// Makes a stored, published manifest again from its own blocks. It writes: give it a copy of the database.
//
//     node devTools/benchTests/remakeManifest.js --databaseFilePath=<copy> --publishedAddressFilePath=<file>
//         --manifestId=<a published manifest> --listedBlockId=<one of its blocks>

const assert = require('assert');
const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../../frameworkLib/stores/stores');
const { describeMembers } = require('../../toolLib/manifestEditor/lib/describeMembers');
const makeManifestEditor = require('../../toolLib/manifestEditor/manifestEditor');

const { values } = commandLineParser.getParameters();
const databaseFilePath = values.databaseFilePath[0];
const publishedAddressFilePath = values.publishedAddressFilePath[0];
const manifestId = values.manifestId[0];
const listedBlockId = values.listedBlockId[0];

const request = { actionName: 'makeManifest', name: 'remakeManifest', description: 'a bench test', recipeHash: 'f'.repeat(64), recipeFileName: '', additive: false };
const idsOf = (memberList) => memberList.map(({ schemaBlockRefId }) => schemaBlockRefId);

const taskList = new taskListPlus();
const addStep = (stepName, work) => {
	taskList.push((args, next) => {
		const startedAt = Date.now();
		work(args, (err, result) => {
			if (!err) {
				console.error(`${Date.now() - startedAt} ms  ${stepName}`);
			}
			next(err && `${stepName}: ${err}`, { ...args, ...result });
		});
	});
};

addStep('the stores are open', (args, next) => {
	openStores({ databaseFilePath, publishedAddressFilePath }, (err, stores) => {
		next(err, err ? undefined : { stores, run: makeManifestEditor({ stores }).run });
	});
});

addStep('show: what it has, and what is newer', ({ run }, next) => {
	run({ actionName: 'showManifest', manifestId: manifestId.slice(0, 8) }, (err, shown) => {
		if (err) {
			next(err);
			return;
		}
		const { memberList, missingBaseList, changedBaseList, newerBlockList } = shown;
		console.error(`    ${memberList.length} blocks, ${missingBaseList.length} missing, ${changedBaseList.length} changed, ${newerBlockList.length} newer`);
		next('', { shown });
	});
});

addStep('its blocks in its order give its ID', ({ run, shown }, next) => {
	run({ ...request, schemaBlockRefIdList: idsOf(shown.memberList) }, (err, made) => {
		assert.ok(!err, err);
		assert.strictEqual(made.manifestId, shown.manifestId);
		assert.strictEqual(made.alreadySaved, true);
		next('');
	});
});

addStep('one block it has, starting from it: the same manifest', ({ run, shown }, next) => {
	run({ ...request, schemaBlockRefIdList: [listedBlockId], startFromManifestId: manifestId }, (err, made) => {
		assert.ok(!err, err);
		assert.strictEqual(made.manifestId, shown.manifestId);
		assert.deepStrictEqual([made.replacedList, made.addedList], [[], []]);
		next('');
	});
});

addStep('its blocks backwards: the same set, in a valid order', ({ run, shown }, next) => {
	run({ ...request, schemaBlockRefIdList: idsOf(shown.memberList).reverse() }, (err, made) => {
		assert.ok(!err, err);
		assert.strictEqual(made.alreadySaved, false);
		run({ actionName: 'showManifest', manifestId: made.manifestId }, (showErr, backwards) => {
			assert.ok(!showErr, showErr);
			const idList = idsOf(backwards.memberList);
			assert.deepStrictEqual([...idList].sort(), idsOf(shown.memberList).sort());
			backwards.memberList.forEach(({ position, requiredSchemaBlockRefIdList = [] }) => {
				requiredSchemaBlockRefIdList.forEach((requiredRefId) => assert.ok(idList.indexOf(requiredRefId) < position));
			});
			// its sentences come from the oldest manifest that has each block, whose recipe may be another
			const withoutRecipe = (memberList) => new Map(memberList.map((oneMember) => [oneMember.schemaBlockRefId, oneMember.description.replace(/ recipe '.*'$/, '')]));
			assert.deepStrictEqual(withoutRecipe(backwards.memberList), withoutRecipe(shown.memberList));
			next('', { backwards });
		});
	});
});

addStep('the sentences written from the blocks are the stored ones', ({ stores, shown }, next) => {
	const storesWithoutManifests = { ...stores, findFirstMembers: (ignored, callback) => callback('', []) };
	const memberList = shown.memberList.map(({ description, ...oneMember }) => oneMember);
	const recipeName = shown.name;
	describeMembers({ stores: storesWithoutManifests, memberList, memberDescriptionByRefId: {}, recipeName }, (err, describedList) => {
		assert.ok(!err, err);
		assert.deepStrictEqual(describedList.map((oneMember) => oneMember.description), shown.memberList.map((oneMember) => oneMember.description));
		next('');
	});
});

addStep('the new one can be deleted, and the published one cannot', ({ run, backwards }, next) => {
	run({ actionName: 'deleteManifest', manifestId: backwards.manifestId }, (err, deleted) => {
		assert.ok(!err, err);
		assert.deepStrictEqual(deleted, { manifestId: backwards.manifestId, deleted: true });
		run({ actionName: 'deleteManifest', manifestId }, (refusal) => {
			assert.match(refusal, /published/);
			run({ actionName: 'list' }, (listErr, { manifestList }) => {
				assert.ok(!manifestList.some((oneManifest) => oneManifest.manifestId === backwards.manifestId));
				assert.ok(manifestList.some((oneManifest) => oneManifest.manifestId.startsWith(manifestId)));
				next(listErr);
			});
		});
	});
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		console.error(err);
		process.exit(1);
	}
	args.stores.close();
	console.error('all right');
});
