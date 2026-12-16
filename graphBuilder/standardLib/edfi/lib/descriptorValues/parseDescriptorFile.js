'use strict';

// Reads one XML file of descriptor values: parseDescriptorFile({ text, sourceFileName }, callback)
// gives { descriptorName, codeValueList }.
//
// Such a file has records of one descriptor. The descriptor's name is that of the record's element,
// not of the file: one file is named otherwise.

const xml2js = require('xml2js');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const fieldNameByElementName = {
		CodeValue: 'codeValue',
		ShortDescription: 'shortDescription',
		Description: 'description',
		Namespace: 'namespace',
	};

	// xml2js gives a record as { <element name>: [<text>, …] }, with its attributes under $ and loose text under _.
	const readRecord = (record) => {
		const entryList = Object.entries(record);
		const oddEntry = entryList.find(
			([elementName, foundList]) =>
				!fieldNameByElementName[elementName] || foundList.length !== 1 || typeof foundList[0] !== 'string',
		);
		if (oddEntry) {
			return { fault: `a record has ${oddEntry[0]} where one plain field was expected: ${JSON.stringify(record)}` };
		}
		const codeValue = Object.fromEntries(
			entryList.map(([elementName, [text]]) => [fieldNameByElementName[elementName], text]),
		);
		return codeValue.codeValue?.trim()
			? { fault: '', codeValue }
			: { fault: `a record has no CodeValue: ${JSON.stringify(record)}` };
	};

	const readDocument = (xmlDocument) => {
		const recordListByElementName = Object.entries(xmlDocument?.InterchangeDescriptors || {}).filter(
			([elementName]) => elementName !== '$',
		);
		const [[elementName, recordList] = []] = recordListByElementName;
		if (recordListByElementName.length !== 1 || !elementName.endsWith('Descriptor')) {
			return { fault: 'expected InterchangeDescriptors with the records of one descriptor' };
		}
		const readList = recordList.map(readRecord);
		return {
			fault: readList.find(({ fault }) => fault)?.fault || '',
			descriptorName: elementName.replace(/Descriptor$/, ''),
			codeValueList: readList.map(({ codeValue }) => codeValue),
		};
	};

	const parseDescriptorFile = ({ text, sourceFileName }, callback) => {
		xml2js.parseString(text, (err, xmlDocument) => {
			const { fault, descriptorName, codeValueList } = err ? { fault: err.message } : readDocument(xmlDocument);
			if (fault) {
				callback(`${moduleName}: ${sourceFileName}: ${fault}`);
				return;
			}
			callback('', { descriptorName, codeValueList });
		});
	};

	return { parseDescriptorFile };
};

module.exports = moduleFunction({ moduleName });
