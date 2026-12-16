'use strict';

// A published manifest's later status (endorsed, superseded) as one new row. The first row is never
// changed; the latest counts. A row records a change, so the status it already has is refused.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openAddressFile } = require('../../../frameworkLib/stores/stores');
const { checkStatusRequest } = require('./checkRequest');
const { confirmReadable } = require('./confirmReadable');
const rules = require('../publishingRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const appendStatus =
	({ addressFilePath }) =>
	(request, callback) => {
		const { manifestId, registrationStatus, note } = request;
		const taskList = new taskListPlus();
		let addressFile;

		taskList.push((args, next) => next(checkStatusRequest(request), args));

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
			const work = (writer, done) =>
				writer.writeRecordRow({ tableName: 'manifestStatusChanges', row: statusRow, identityColumnNameList: [] }, done);
			addressFile.writeInOneTransaction({ doing: `${moduleName}: changing the status of ${manifestId}`, work }, (err) =>
				next(err, { ...args, changedAt }),
			);
		});

		taskList.push((args, next) => {
			addressFile.close();
			addressFile = undefined;
			const readBack = ({ addressFile: readFile }, done) =>
				readFile.findLatestStatus({ manifestId }, (err, latestRow) =>
					done(err || (latestRow && latestRow.registrationStatus === registrationStatus ? '' : `the newest status of ${manifestId} is not '${registrationStatus}'`)),
				);
			confirmReadable({ addressFilePath, readBack }, (err, confirmed) => next(err, { ...args, confirmed }));
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (addressFile) {
				addressFile.close();
			}
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			callback('', { manifestId, formerStatus: args.formerStatus, registrationStatus, changedAt: args.changedAt, ...args.confirmed });
		});
	};

module.exports = { appendStatus };
