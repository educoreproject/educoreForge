'use strict';

// One zip archive from a list of in-memory entries: the same bytes every time for the same entries.
//
//     buildZipBuffer({ zipEntryList: [{ entryPath, contentBuffer }] }, callback)  ->  callback(err, { zipBuffer })
//
// Nothing is read from the machine: entries go in byte order of their path, every entry carries the date 1980-01-01 00:00
// (the earliest a zip can say) and the mode of a plain file, 0644; there are no extra fields, comments or data
// descriptors. Each entry is deflated at level 9 by Node's zlib, or stored when deflating would not make it smaller.
// The one thing left to the machine is zlib itself: another zlib could compress differently.
//
// The algorithm is the old forge's lib/deterministic-zip.js, kept byte for byte so the old downloads can be compared
// with the new ones. Refused by name: no entries, content that is not a Buffer, the same path twice, and a path that is
// absolute, holds a backslash, or has an empty, '.' or '..' part (so unzipping never writes outside its folder).

const zlib = require('zlib');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// These are the zip format's own numbers (APPNOTE 4.3), not settings.
const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const ZIP_VERSION = 20; // 2.0: deflate and folders
const MADE_BY_UNIX = (3 << 8) | ZIP_VERSION;
const UTF8_NAME_FLAG = 0x0800;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
const FIXED_DOS_TIME = 0; // 00:00:00
const FIXED_DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
const PLAIN_FILE_EXTERNAL_ATTRIBUTES = (0o100644 << 16) >>> 0;
const ZIP32_LIMIT = 0xffffffff;
const ENTRY_COUNT_LIMIT = 0xffff;

const entryPathFault = (entryPath) => {
	if (typeof entryPath !== 'string' || entryPath === '') {
		return 'an entryPath must be a string that is not empty';
	}
	if (entryPath.startsWith('/') || entryPath.includes('\\')) {
		return `entryPath '${entryPath}' is absolute or holds a backslash; an entry is a relative path with '/' between its parts`;
	}
	const badPartList = entryPath.split('/').filter((pathPart) => pathPart === '' || pathPart === '.' || pathPart === '..');
	return badPartList.length ? `entryPath '${entryPath}' has an empty, '.' or '..' part` : '';
};

const entryListFault = (zipEntryList) => {
	if (!Array.isArray(zipEntryList) || zipEntryList.length === 0) {
		return 'zipEntryList must be a list of { entryPath, contentBuffer } with something in it; an empty archive is refused';
	}
	if (zipEntryList.length > ENTRY_COUNT_LIMIT) {
		return `${zipEntryList.length} entries are more than the ${ENTRY_COUNT_LIMIT} a zip32 archive can hold`;
	}
	const seenPathSet = new Set();
	const faultList = zipEntryList
		.map((zipEntry) => {
			const pathFault = entryPathFault(zipEntry && zipEntry.entryPath);
			if (pathFault) {
				return pathFault;
			}
			if (!Buffer.isBuffer(zipEntry.contentBuffer)) {
				return `entry '${zipEntry.entryPath}' has no contentBuffer (a Buffer is needed)`;
			}
			if (seenPathSet.has(zipEntry.entryPath)) {
				return `entryPath '${zipEntry.entryPath}' is there twice`;
			}
			seenPathSet.add(zipEntry.entryPath);
			return '';
		})
		.filter(Boolean);
	return faultList.join('; ');
};

const compressedFormOf = (contentBuffer) => {
	const deflatedBuffer = zlib.deflateRawSync(contentBuffer, { level: 9 });
	return deflatedBuffer.length < contentBuffer.length
		? { compressionMethod: METHOD_DEFLATE, storedBuffer: deflatedBuffer }
		: { compressionMethod: METHOD_STORE, storedBuffer: contentBuffer };
};

const localHeaderOf = ({ nameBuffer, compressionMethod, crc32Value, storedSize, contentSize }) => {
	const headerBuffer = Buffer.alloc(30);
	headerBuffer.writeUInt32LE(LOCAL_FILE_HEADER_SIGNATURE, 0);
	headerBuffer.writeUInt16LE(ZIP_VERSION, 4);
	headerBuffer.writeUInt16LE(UTF8_NAME_FLAG, 6);
	headerBuffer.writeUInt16LE(compressionMethod, 8);
	headerBuffer.writeUInt16LE(FIXED_DOS_TIME, 10);
	headerBuffer.writeUInt16LE(FIXED_DOS_DATE, 12);
	headerBuffer.writeUInt32LE(crc32Value, 14);
	headerBuffer.writeUInt32LE(storedSize, 18);
	headerBuffer.writeUInt32LE(contentSize, 22);
	headerBuffer.writeUInt16LE(nameBuffer.length, 26);
	headerBuffer.writeUInt16LE(0, 28); // extra field length
	return Buffer.concat([headerBuffer, nameBuffer]);
};

const centralRecordOf = ({ nameBuffer, compressionMethod, crc32Value, storedSize, contentSize, localHeaderOffset }) => {
	const recordBuffer = Buffer.alloc(46);
	recordBuffer.writeUInt32LE(CENTRAL_DIRECTORY_SIGNATURE, 0);
	recordBuffer.writeUInt16LE(MADE_BY_UNIX, 4);
	recordBuffer.writeUInt16LE(ZIP_VERSION, 6);
	recordBuffer.writeUInt16LE(UTF8_NAME_FLAG, 8);
	recordBuffer.writeUInt16LE(compressionMethod, 10);
	recordBuffer.writeUInt16LE(FIXED_DOS_TIME, 12);
	recordBuffer.writeUInt16LE(FIXED_DOS_DATE, 14);
	recordBuffer.writeUInt32LE(crc32Value, 16);
	recordBuffer.writeUInt32LE(storedSize, 20);
	recordBuffer.writeUInt32LE(contentSize, 24);
	recordBuffer.writeUInt16LE(nameBuffer.length, 28);
	recordBuffer.writeUInt16LE(0, 30); // extra field length
	recordBuffer.writeUInt16LE(0, 32); // comment length
	recordBuffer.writeUInt16LE(0, 34); // disk number
	recordBuffer.writeUInt16LE(0, 36); // internal attributes
	recordBuffer.writeUInt32LE(PLAIN_FILE_EXTERNAL_ATTRIBUTES, 38);
	recordBuffer.writeUInt32LE(localHeaderOffset, 42);
	return Buffer.concat([recordBuffer, nameBuffer]);
};

const endRecordOf = ({ entryCount, centralDirectorySize, centralDirectoryOffset }) => {
	const endBuffer = Buffer.alloc(22);
	endBuffer.writeUInt32LE(END_OF_CENTRAL_DIRECTORY_SIGNATURE, 0);
	endBuffer.writeUInt16LE(0, 4); // this disk
	endBuffer.writeUInt16LE(0, 6); // disk of the central directory
	endBuffer.writeUInt16LE(entryCount, 8);
	endBuffer.writeUInt16LE(entryCount, 10);
	endBuffer.writeUInt32LE(centralDirectorySize, 12);
	endBuffer.writeUInt32LE(centralDirectoryOffset, 16);
	endBuffer.writeUInt16LE(0, 20); // comment length
	return endBuffer;
};

const byPathBytes = (leftEntry, rightEntry) =>
	Buffer.compare(Buffer.from(leftEntry.entryPath, 'utf8'), Buffer.from(rightEntry.entryPath, 'utf8'));

const buildZipBuffer = ({ zipEntryList } = {}, callback) => {
	const listFault = entryListFault(zipEntryList);
	if (listFault) {
		callback(`${moduleName} refused: ${listFault}`);
		return;
	}

	const localPartList = [];
	const centralPartList = [];
	let byteOffset = 0;
	let sizeFault = '';
	zipEntryList
		.slice()
		.sort(byPathBytes)
		.forEach((zipEntry) => {
			if (sizeFault) {
				return;
			}
			const nameBuffer = Buffer.from(zipEntry.entryPath, 'utf8');
			const { compressionMethod, storedBuffer } = compressedFormOf(zipEntry.contentBuffer);
			const recordFields = {
				nameBuffer,
				compressionMethod,
				crc32Value: zlib.crc32(zipEntry.contentBuffer) >>> 0,
				storedSize: storedBuffer.length,
				contentSize: zipEntry.contentBuffer.length,
				localHeaderOffset: byteOffset,
			};
			if (recordFields.contentSize > ZIP32_LIMIT || byteOffset > ZIP32_LIMIT) {
				sizeFault = `entry '${zipEntry.entryPath}' passes the 4 GiB zip32 limit; zip64 is not written`;
				return;
			}
			const localHeaderBuffer = localHeaderOf(recordFields);
			localPartList.push(localHeaderBuffer, storedBuffer);
			centralPartList.push(centralRecordOf(recordFields));
			byteOffset += localHeaderBuffer.length + storedBuffer.length;
		});
	const centralDirectoryBuffer = Buffer.concat(centralPartList);
	if (!sizeFault && byteOffset + centralDirectoryBuffer.length > ZIP32_LIMIT) {
		sizeFault = 'the archive passes the 4 GiB zip32 limit; zip64 is not written';
	}
	if (sizeFault) {
		callback(`${moduleName} refused: ${sizeFault}`);
		return;
	}

	const endBuffer = endRecordOf({
		entryCount: zipEntryList.length,
		centralDirectorySize: centralDirectoryBuffer.length,
		centralDirectoryOffset: byteOffset,
	});
	callback('', { zipBuffer: Buffer.concat([...localPartList, centralDirectoryBuffer, endBuffer]) });
};

module.exports = { buildZipBuffer };
