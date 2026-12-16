'use strict';

// Lists what is stored, shows one manifest, and deletes one.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { findIncomplete } = require('./findIncomplete');
const { findPlace } = require('./findPlace');
const { readRequiredSubjects } = require('./readRequiredSubjects');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// EVERYTHING

const list = ({ stores }) => (request, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		stores.getBlockRowList({}, (err, rowList) => {
			if (err) {
				next(err);
				return;
			}
			const blockList = rowList.map(({ schemaBlockRefId, subject, createdAt }) => ({ schemaBlockRefId, subject, createdAt }));
			next('', { ...args, blockList });
		});
	});

	taskList.push((args, next) => {
		stores.getManifestList({}, (err, rowList) => {
			if (err) {
				next(err);
				return;
			}
			const manifestList = rowList.map(({ manifestId, name, createdAt, blockCount }) => ({ manifestId, name, createdAt, blockCount }));
			next('', { ...args, manifestList });
		});
	});

	pipeRunner(taskList.getList(), {}, (err, args) => callback(err && `${moduleName}: ${err}`, args));
};

// --------------------------------------------------
// ONE MANIFEST

// blockRowList has the newest first
const findNewerBlocks = ({ memberList, blockRowList }) => {
	const newestByPlace = new Map();
	blockRowList.forEach((oneRow) => {
		const { place } = findPlace(oneRow);
		if (!newestByPlace.has(place)) {
			newestByPlace.set(place, oneRow);
		}
	});
	return memberList
		.map((oneMember) => ({ member: oneMember, newest: newestByPlace.get(findPlace(oneMember).place) }))
		.filter(({ member, newest }) => newest.createdAt > member.createdAt)
		.map(({ member, newest }) => ({
			schemaBlockRefId: member.schemaBlockRefId,
			subject: member.subject,
			createdAt: member.createdAt,
			newerSchemaBlockRefId: newest.schemaBlockRefId,
			newerSubject: newest.subject,
			newerCreatedAt: newest.createdAt,
		}));
};

const showManifest = ({ stores }) => ({ manifestId }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		stores.getManifest({ manifestId }, (err, manifest) => next(err, { ...args, manifest }));
	});

	taskList.push((args, next) => {
		stores.getBlockRowList({}, (err, blockRowList) => next(err, { ...args, blockRowList }));
	});

	taskList.push((args, next) => {
		const { manifest, blockRowList } = args;
		const rowByRefId = new Map(blockRowList.map((oneRow) => [oneRow.schemaBlockRefId, oneRow]));
		const memberList = manifest.memberList.map((oneMember) => {
			const { byteCount, createdAt } = rowByRefId.get(oneMember.schemaBlockRefId);
			return { ...oneMember, byteCount, createdAt };
		});
		const newerBlockList = findNewerBlocks({ memberList, blockRowList });

		readRequiredSubjects({ stores, memberList }, (err, requiredSubjectTable) => {
			if (err) {
				next(err);
				return;
			}
			const result = { ...manifest, memberList, ...findIncomplete({ memberList, requiredSubjectTable }), newerBlockList };
			next('', { ...args, result });
		});
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		callback(err && `${moduleName}: ${err}`, err ? undefined : args.result);
	});
};

// --------------------------------------------------
// DELETE

const deleteManifest = ({ stores }) => ({ manifestId }, callback) => {
	stores.deleteManifest({ manifestId }, (err) => {
		callback(err && `${moduleName}: ${err}`, err ? undefined : { manifestId, deleted: true });
	});
};

module.exports = { list, showManifest, deleteManifest };
