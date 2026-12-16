'use strict';

// Finds the questions that the fields ask: findQuestions({ fieldList, readablePath })
// gives one for each, with its fields.
//
// SIF asks the same thing in many objects: a student, a teacher and a contact each have a
// Name/LastName. Fields with the same name, description and place in their object are one question.
//
// SIF has a column of CEDS IDs. When the fields of one question name more than one ID, SIF itself
// says that they differ, and the question is split by ID. Nothing else is made of that column.

const crypto = require('crypto');

const sampleSize = 12;

const distinctCedsIdsOf = (fieldList) => [
	...new Set(fieldList.map(({ cedsElementId }) => cedsElementId).filter((cedsElementId) => cedsElementId)),
];

const splitByCedsId = (fieldList) =>
	distinctCedsIdsOf(fieldList).length > 1
		? [...Map.groupBy(fieldList, ({ cedsElementId }) => cedsElementId).values()].map((partList) => ({
				fieldList: partList,
				splitCedsId: partList[0].cedsElementId,
			}))
		: [{ fieldList }];

const describeQuestion = ({ fieldList, splitCedsId = null, readablePath }) => {
	const [{ name, description, relativePath, sharedBlock, cedsElementId }] = fieldList;
	const objectNameList = [...new Set(fieldList.map(({ objectName }) => objectName))].sort();
	const isSameCedsId = fieldList.every((field) => field.cedsElementId === cedsElementId);

	// The @ of an attribute is no part of its name.
	const nameList = relativePath.split('/').map((pathPart) => pathPart.replace(/^@/, ''));

	// The four parts and their order are the question's identity. Another order makes other IDs.
	const identityText = JSON.stringify([name, description ?? null, relativePath, splitCedsId]);

	return {
		name,
		description,
		fieldList,
		carriedProperties: {
			questionRefId: crypto.createHash('sha256').update(identityText).digest('hex'),
			relativePath,
			contextText: readablePath({ nameList }),
			instanceCount: fieldList.length,
			sharedBlock,
			objectNameList,
			objectNameSampleList: objectNameList.slice(0, sampleSize),
			cedsElementId: isSameCedsId ? cedsElementId : undefined,
		},
	};
};

const findQuestions = ({ fieldList, readablePath }) =>
	[
		...Map.groupBy(fieldList, ({ name, description, relativePath }) =>
			JSON.stringify([name, description ?? null, relativePath]),
		).values(),
	]
		.flatMap(splitByCedsId)
		.map((question) => describeQuestion({ ...question, readablePath }));

module.exports = { findQuestions };
