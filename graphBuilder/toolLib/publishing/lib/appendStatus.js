'use strict';

// A published manifest's later status (endorsed, superseded) as one new row. The first row is never
// changed; the latest counts. A row records a change, so the status it already has is refused. Written into
// a clone of the file that takes the live file's place when whole (writeByCopy).

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openAddressFile } = require('../../../frameworkLib/stores/stores');
const { checkStatusRequest } = require('./checkRequest');
const { writeByCopy } = require('./writeByCopy');
const rules = require('../publishingRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// gives { changedFile, formerStatus, changedAt }
const writeIntoFile = ({ addressFilePath, request }, callback) => {
	const { manifestId, registrationStatus, note } = request;
	const taskList = new taskListPlus();
	let addressFile;

	taskList.push((args, next) => {
		openAddressFile({ addressFilePath, accessMode: 'write' }, (err, opened) => {
			addressFile = opened;
			next(err, args);
		});
	});

	taskList.push((args, next) => {
		addressFile.findAgent({ agentIri: rules.publisherAgentIri }, (err, { isKnown } = {}) =>
			next(err || (isKnown ? '' : `the agent ${rules.publisherAgentIri} is not in the address file's agents`), args),
		);
	});

	taskList.push((args, next) => {
		addressFile.findLatestStatus({ manifestId }, (err, latestRow) => {
			if (err || !latestRow) {
				next(err || `manifest ${manifestId} is not published`);
				return;
			}
			const isSame = latestRow.registrationStatus === registrationStatus;
			next(isSame ? `'${registrationStatus}' is already the status of manifest ${manifestId}; a new row records a change` : '', {
				...args,
				formerStatus: latestRow.registrationStatus,
			});
		});
	});

	taskList.push((args, next) => {
		const changedAt = new Date().toISOString();
		const statusRow = {
			manifestRefId: manifestId,
			registrationStatus,
			registrationAuthority: rules.registrationAuthorityIri,
			changedAt,
			changedByAgentIri: rules.publisherAgentIri,
			note: note === undefined ? null : note,
		};
		const work = (writer, done) => writer.writeRecordRow({ tableName: 'manifestStatusChanges', row: statusRow, identityColumnNameList: [] }, done);
		addressFile.writeInOneTransaction({ doing: `${moduleName}: changing the status of ${manifestId}`, work }, (err) => next(err, { ...args, changedAt }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (addressFile) {
			addressFile.close();
		}
		callback(err, err ? undefined : { changedFile: true, formerStatus: args.formerStatus, changedAt: args.changedAt });
	});
};

const appendStatus =
	({ addressFilePath }) =>
	(request, callback) => {
		const { manifestId, registrationStatus } = request;
		const refusal = checkStatusRequest(request);
		if (refusal) {
			callback(`${moduleName}: ${refusal}`);
			return;
		}
		const write = ({ copyFilePath }, done) => writeIntoFile({ addressFilePath: copyFilePath, request }, done);
		const readBack = ({ addressFile }, done) =>
			addressFile.findLatestStatus({ manifestId }, (err, latestRow) =>
				done(err || (latestRow && latestRow.registrationStatus === registrationStatus ? '' : `the newest status of ${manifestId} is not '${registrationStatus}'`)),
			);
		writeByCopy({ addressFilePath, dryRun: request.dryRun === true, write, readBack }, (err, written) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			callback('', { manifestId, registrationStatus, dryRun: request.dryRun === true, ...written });
		});
	};

module.exports = { appendStatus };
