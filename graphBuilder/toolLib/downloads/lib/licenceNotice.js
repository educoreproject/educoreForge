'use strict';

// The licence notice that travels in every zip of a standard, when the rules give one.
//
//     makeLicenceNotice({ notice, snapshotPath }, callback)  ->  callback(err, { noticeEntryList, noticeReadmeText })
//
// notice is the standard's row of licenceNoticeList, or undefined (then both are empty). The agreement, when the row names
// one, is read from the snapshot and must be the file its sha256 names; it rides at the zip's top under the same path.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const { noticeTexts } = require('./readmeText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const noticeFileName = 'NOTICE.txt';

const makeLicenceNotice = ({ notice, snapshotPath }, callback) => {
	if (!notice) {
		callback('', { noticeEntryList: [], noticeReadmeText: '' });
		return;
	}
	const { standardKey, agreementRelativePath, agreementSha256 } = notice;
	const writeNotice = (agreementEntryList) =>
		noticeTexts({ notice, agreementEntryPath: agreementRelativePath }, (err, { noticeFileText, noticeReadmeText } = {}) => {
			if (err) {
				callback(err);
				return;
			}
			const noticeEntry = { entryPath: noticeFileName, contentBuffer: Buffer.from(noticeFileText, 'utf8') };
			callback('', { noticeEntryList: [noticeEntry, ...agreementEntryList], noticeReadmeText });
		});
	if (!agreementRelativePath) {
		writeNotice([]);
		return;
	}
	fs.readFile(path.join(snapshotPath, agreementRelativePath), (readError, agreementBuffer) => {
		if (readError) {
			callback(`${moduleName}: ${standardKey}: the agreement ${agreementRelativePath} can't be read: ${readError.message}`);
			return;
		}
		if (crypto.createHash('sha256').update(agreementBuffer).digest('hex') !== agreementSha256) {
			callback(`${moduleName}: ${standardKey}: the agreement ${agreementRelativePath} is not the file the rules name by its sha256`);
			return;
		}
		writeNotice([{ entryPath: agreementRelativePath, contentBuffer: agreementBuffer }]);
	});
};

module.exports = { makeLicenceNotice };
