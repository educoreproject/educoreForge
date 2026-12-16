'use strict';

// What one XML file of descriptor values says: readDescriptorText({ text, fileName }, callback) gives
// { statementList }. A field that isn't in this table is a statement under its own name, so that it
// shows as lost.

const xml2js = require('xml2js');

const { placeOfConstruct, placeOfOption, sayOne, sayPartOf } = require('./statementForms');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const predicateByElementName = {
	CodeValue: 'codeValue',
	ShortDescription: 'shortDescription',
	Description: 'valueDescription',
	Namespace: 'namespace',
};

const sayRecord = ({ record, elementName, fileName }) => {
	const ownerPlace = placeOfConstruct({
		constructType: 'descriptor',
		constructName: elementName.replace(/Descriptor$/, ''),
	});
	const place = placeOfOption({ ownerPlace, optionText: String(record.CodeValue) });
	return [
		sayPartOf({ place, ownerPlace, sourceLocation: fileName }),
		...Object.entries(record).map(([fieldName, found]) =>
			sayOne({ place, predicate: predicateByElementName[fieldName] || fieldName, object: found, sourceLocation: fileName }),
		),
	];
};

const readDescriptorText = ({ text, fileName }, callback) => {
	xml2js.parseString(text, (err, xmlDocument) => {
		if (err) {
			callback(`${moduleName}: ${fileName}: ${err.message}`);
			return;
		}
		// The root's attributes say which schema the file follows.
		const { $: schemaAttributes, ...recordListByElementName } = xmlDocument.InterchangeDescriptors;
		const statementList = Object.entries(recordListByElementName).flatMap(([elementName, recordList]) =>
			recordList.flatMap((record) => sayRecord({ record, elementName, fileName })),
		);
		callback('', { statementList });
	});
};

module.exports = { readDescriptorText };
