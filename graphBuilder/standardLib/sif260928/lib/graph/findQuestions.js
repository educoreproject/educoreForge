'use strict';

// Finds the questions that the fields ask: findQuestions({ fieldList }) gives one for each, with
// its fields.
//
// SIF asks the same thing in many objects: a student, a teacher and a contact each have a
// Name/LastName. Fields with the same name, description and place in their object are one question.
//
// SIF has a column of CEDS IDs. When the fields of one question name more than one ID, SIF itself
// says that they differ, and the question is split by ID. Nothing else is made of that column.

const crypto = require('crypto');
const { groupInOrder } = require('./groupInOrder');
const { makeReadablePath } = require('./makeReadablePath');

const sampleSize = 12;

const distinctCedsIdsOf = (fieldList) => [
	...new Set(fieldList.map(({ cedsElementId }) => cedsElementId).filter((cedsElementId) => cedsElementId)),
];

const splitByCedsId = (fieldList) =>
	distinctCedsIdsOf(fieldList).length > 1
		? groupInOrder({ itemList: fieldList, textOf: ({ cedsElementId = '' }) => cedsElementId }).map((partList) => ({
				fieldList: partList,
				splitCedsId: partList[0].cedsElementId,
			}))
		: [{ fieldList }];

const describeQuestion = ({ fieldList, splitCedsId = null }) => {
	const [{ name, description, relativePath, sharedBlock, cedsElementId }] = fieldList;
	const objectNameList = [...new Set(fieldList.map(({ objectName }) => objectName))].sort();
	const isSameCedsId = fieldList.every((field) => field.cedsElementId === cedsElementId);

	// The four parts and their order are the question's identity. Another order makes other IDs.
	const identityText = JSON.stringify([name, description ?? null, relativePath, splitCedsId]);

	return {
		name,
		description,
		fieldList,
		carriedProperties: {
			questionRefId: crypto.createHash('sha256').update(identityText).digest('hex'),
			relativePath,
			contextText: makeReadablePath(relativePath),
			instanceCount: fieldList.length,
			sharedBlock,
			objectNameList,
			objectNameSampleList: objectNameList.slice(0, sampleSize),
			cedsElementId: isSameCedsId ? cedsElementId : undefined,
		},
	};
};

const findQuestions = ({ fieldList }) =>
	groupInOrder({
		itemList: fieldList,
		textOf: ({ name, description, relativePath }) => JSON.stringify([name, description ?? null, relativePath]),
	})
		.flatMap(splitByCedsId)
		.map(describeQuestion);

module.exports = { findQuestions };
