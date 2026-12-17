'use strict';

// The last step of every write: open the file read-only, as the website does, and read back what was just
// written. A write stopped halfway leaves a journal that only a writer can roll back, and until one does the
// website reads nothing at all (P9). So a write is not done until a reader has seen it.
// Gives { readableReadOnly: true }, or an error that names the file.

const { openAddressFile } = require('../../../frameworkLib/stores/stores');

const confirmReadable = ({ addressFilePath, readBack }, callback) => {
	openAddressFile({ addressFilePath, accessMode: 'read' }, (err, addressFile) => {
		if (err) {
			callback(`${addressFilePath} was written but cannot be read as the website reads it: ${err}`);
			return;
		}
		readBack({ addressFile }, (readErr) => {
			addressFile.close();
			callback(readErr && `${addressFilePath} was written but reading it back failed: ${readErr}`, readErr ? undefined : { readableReadOnly: true });
		});
	});
};

module.exports = { confirmReadable };
