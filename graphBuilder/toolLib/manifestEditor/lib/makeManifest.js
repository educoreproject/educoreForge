'use strict';

// Makes a manifest from chosen blocks, with or without one to start from, and saves it.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { describeMembers } = require('./describeMembers');
const { findIncomplete } = require('./findIncomplete');
const { findWholeIds } = require('./findWholeIds');
const { placeBlocks } = require('./placeBlocks');
const { readRequiredSubjects } = require('./readRequiredSubjects');
const { sortBlocks } = require('./sortBlocks');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const hasSameBlocks = (oneList, otherList) => {
	const otherRefIds = new Set(otherList.map(({ schemaBlockRefId }) => schemaBlockRefId));
	return oneList.length === otherList.length && oneList.every(({ schemaBlockRefId }) => otherRefIds.has(schemaBlockRefId));
};

const makeManifest = ({ stores }) => (request, callback) => {
	const { name, description, recipeHash, recipeFileName, additive, memberDescriptionByRefId = {} } = request;
	const { schemaBlockRefIdList, startFromManifestId } = request;
	const taskList = new taskListPlus();

	// --------------------------------------------------
	// THE LISTED BLOCKS

	taskList.push((args, next) => {
		findWholeIds({ stores, kind: 'block', idList: schemaBlockRefIdList }, (err, wholeIdList) => {
			next(err, { ...args, wholeIdList });
		});
	});

	taskList.push((args, next) => {
		stores.getBlockRowList({ schemaBlockRefIdList: args.wholeIdList }, (err, rowList) => {
			if (err) {
				next(err);
				return;
			}
			const newBlockList = rowList.map(({ schemaBlockRefId, blockType, subject, requiredSchemaBlockRefIdList }) => ({
				schemaBlockRefId,
				blockType,
				subject,
				...(requiredSchemaBlockRefIdList && { requiredSchemaBlockRefIdList }),
			}));
			next('', { ...args, newBlockList });
		});
	});

	// --------------------------------------------------
	// THE STARTING MANIFEST

	taskList.push((args, next) => {
		const idList = startFromManifestId ? [startFromManifestId] : [];
		findWholeIds({ stores, kind: 'manifest', idList }, (err, wholeIdList) => {
			next(err, { ...args, basedOnManifestId: err ? undefined : wholeIdList[0] });
		});
	});

	taskList.push((args, next) => {
		const { basedOnManifestId } = args;
		if (!basedOnManifestId) {
			next('', { ...args, startingMemberList: [] });
			return;
		}
		stores.getManifest({ manifestId: basedOnManifestId }, (err, manifest) => {
			next(err, { ...args, startingMemberList: err ? undefined : manifest.memberList });
		});
	});

	// --------------------------------------------------
	// PLACE AND SORT

	taskList.push((args, next) => {
		const { startingMemberList, newBlockList } = args;
		const { problem, ...placed } = placeBlocks({ startingMemberList, newBlockList, additive });
		if (problem) {
			next(problem);
			return;
		}
		const { replacedList } = placed;
		const addedList = placed.addedList.map(({ schemaBlockRefId }) => schemaBlockRefId);
		next('', { ...args, replacedList, addedList, memberList: sortBlocks(placed) });
	});

	// --------------------------------------------------
	// LOOK FOR INCOMPLETE BLOCKS

	taskList.push((args, next) => {
		const { memberList } = args;
		readRequiredSubjects({ stores, memberList }, (err, requiredSubjectTable) => {
			if (err) {
				next(err);
				return;
			}
			next('', { ...args, ...findIncomplete({ memberList, requiredSubjectTable }) });
		});
	});

	// --------------------------------------------------
	// SAVE, UNLESS IT IS THE STARTING MANIFEST AGAIN

	taskList.push((args, next) => {
		const { memberList, startingMemberList, basedOnManifestId } = args;
		if (basedOnManifestId && hasSameBlocks(memberList, startingMemberList)) {
			next('skipRestOfPipe', { ...args, manifestId: basedOnManifestId, alreadySaved: true });
			return;
		}
		describeMembers({ stores, memberList, memberDescriptionByRefId, recipeName: name }, (err, describedList) => {
			next(err, { ...args, memberList: describedList });
		});
	});

	taskList.push((args, next) => {
		const { memberList, basedOnManifestId } = args;
		const manifest = {
			...{ name, description, recipeName: name, recipeHash, recipeFileName },
			...(basedOnManifestId && { basedOnManifestId }),
			memberList,
		};
		stores.saveManifest(manifest, (err, saved) => next(err, { ...args, ...saved }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err && err !== 'skipRestOfPipe') {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const { manifestId, alreadySaved, memberList, replacedList, addedList, missingBaseList, changedBaseList } = args;
		const memberCount = memberList.length;
		callback('', { manifestId, alreadySaved, memberCount, replacedList, addedList, missingBaseList, changedBaseList });
	});
};

module.exports = { makeManifest };
