'use strict';

const { compositionKeywordList } = require('../dereferenced/dereferencedKeywords.json');

const isObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);

const sortMembers = (memberName, content) =>
	isObject(content) ? Object.fromEntries(Object.entries(content).sort(([a], [b]) => (a < b ? -1 : 1))) : content;

const textWithoutDescription = (shape) => JSON.stringify({ ...shape, description: undefined }, sortMembers);

// Puts the $ref back where the publisher's tool put a copy. The forge's walk has a module for the same question, and this one
// doesn't use it on purpose: a mistake in one would otherwise be hidden by the other.
const makeRestoreReferences = ({ shapeByName }) => {
	const nameListByText = new Map();
	shapeByName.forEach((shape, schemaName) => {
		const text = textWithoutDescription(shape);
		nameListByText.set(text, [...(nameListByText.get(text) || []), schemaName]);
	});

	const findComponentName = (shape) => {
		const nameList = nameListByText.get(textWithoutDescription(shape)) || [];
		return nameList.length > 1 ? nameList.find((schemaName) => schemaName === shape.title) : nameList[0];
	};

	const restorePart = (shape) => {
		const schemaName = isObject(shape) ? findComponentName(shape) : undefined;
		if (schemaName === undefined) {
			return isObject(shape) ? restoreParts(shape) : shape;
		}
		const { description } = shape;
		return { $ref: `#/components/schemas/${schemaName}`, ...(description !== undefined && { description }) };
	};

	const restoreMap = (shapeMap) =>
		Object.fromEntries(Object.entries(shapeMap).map(([partName, shape]) => [partName, restorePart(shape)]));

	const restorerByKeyword = {
		properties: restoreMap,
		definitions: restoreMap,
		items: restorePart,
		...Object.fromEntries(compositionKeywordList.map((keywordName) => [keywordName, (shapeList) => shapeList.map(restorePart)])),
	};

	// The component itself stays: only what stands inside it can be a copy.
	const restoreParts = (shape) =>
		Object.fromEntries(
			Object.entries(shape).map(([keywordName, content]) => [
				keywordName,
				restorerByKeyword[keywordName] ? restorerByKeyword[keywordName](content) : content,
			])
		);

	return restoreParts;
};

module.exports = makeRestoreReferences;
