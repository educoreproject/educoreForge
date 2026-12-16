'use strict';

// Where a snapshot's bytes came from, as its standardSourceLocation says on its sourceUrl lines.
//
//     readSourceUrlRecord({ snapshotPath }, callback)  ->  callback(err, { sourceUrlRecord })
//
// No sourceUrl lines at all is an answer: the address is not recorded, and every field is null. Some lines without the
// rest, an unknown line, a line twice, an unknown relation or an address that is not one https:// URL is refused by name,
// so a half-recorded address is never shown as if it were whole.

const fs = require('fs');
const path = require('path');

const { sourceUrlRelationList, notRecordedText } = require('./sourceUrlRelationTable.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const locationFileName = 'standardSourceLocation';
const fieldNameList = ['sourceUrl', 'sourceUrlRelation', 'sourceUrlPage', 'sourceUrlNote', 'sourceUrlVerification'];
const alwaysRequiredFieldNameList = ['sourceUrl', 'sourceUrlRelation', 'sourceUrlVerification'];
const addressFieldNameList = ['sourceUrl', 'sourceUrlPage'];
const addressPattern = /^https:\/\/\S+$/;
const linePattern = /^(sourceUrl[A-Za-z]*):[ \t]*(.*?)[ \t]*$/;
const relationByName = new Map(sourceUrlRelationList.map((relation) => [relation.relationName, relation]));

const notRecordedRecord = { ...Object.fromEntries(fieldNameList.map((fieldName) => [fieldName, null])), sourceUrlRelationText: null };

const readLines = (locationText) => {
	const valueByFieldName = {};
	const faultList = [];
	locationText.split('\n').forEach((line) => {
		const lineMatch = linePattern.exec(line);
		if (!lineMatch) {
			return;
		}
		const [, fieldName, fieldValue] = lineMatch;
		if (!fieldNameList.includes(fieldName)) {
			faultList.push(`an unknown line '${fieldName}'`);
			return;
		}
		if (fieldName in valueByFieldName) {
			faultList.push(`'${fieldName}' twice`);
			return;
		}
		valueByFieldName[fieldName] = fieldValue;
	});
	return { valueByFieldName, faultList };
};

const recordOf = ({ valueByFieldName, describedAs }) => {
	const givenFieldNameList = fieldNameList.filter((fieldName) => fieldName in valueByFieldName);
	if (givenFieldNameList.length === 0) {
		return { sourceUrlRecord: notRecordedRecord };
	}
	const relation = relationByName.get(valueByFieldName.sourceUrlRelation);
	const requiredFieldNameList = [...alwaysRequiredFieldNameList, ...(relation ? relation.requiredFieldNameList : [])];
	const missingFieldNameList = requiredFieldNameList.filter((fieldName) => !valueByFieldName[fieldName]);
	if (missingFieldNameList.length) {
		return { fault: `${describedAs} gives ${givenFieldNameList.join(', ')} but not ${missingFieldNameList.join(', ')}; to record no address, give none of the sourceUrl lines` };
	}
	if (!relation) {
		return { fault: `${describedAs} names the relation '${valueByFieldName.sourceUrlRelation}'; the relations are ${[...relationByName.keys()].join(', ')}` };
	}
	const badAddressList = addressFieldNameList.filter((fieldName) => fieldName in valueByFieldName && !addressPattern.test(valueByFieldName[fieldName]));
	if (badAddressList.length) {
		return { fault: `${describedAs} gives ${badAddressList.join(', ')} that is not one https:// address; anything said about it belongs on sourceUrlNote` };
	}
	return {
		sourceUrlRecord: {
			...Object.fromEntries(fieldNameList.map((fieldName) => [fieldName, valueByFieldName[fieldName] || null])),
			sourceUrlRelationText: relation.displayText,
		},
	};
};

const readSourceUrlRecord = ({ snapshotPath }, callback) => {
	const locationFilePath = path.join(snapshotPath, locationFileName);
	fs.readFile(locationFilePath, 'utf8', (readError, locationText) => {
		if (readError) {
			callback(`${moduleName}: every snapshot has a ${locationFileName}: ${readError.message}`);
			return;
		}
		const { valueByFieldName, faultList } = readLines(locationText);
		if (faultList.length) {
			callback(`${moduleName}: ${locationFilePath} has ${faultList.join(', ')}`);
			return;
		}
		const { fault, sourceUrlRecord } = recordOf({ valueByFieldName, describedAs: locationFilePath });
		callback(fault ? `${moduleName}: ${fault}` : '', { sourceUrlRecord });
	});
};

module.exports = { readSourceUrlRecord, notRecordedText };
