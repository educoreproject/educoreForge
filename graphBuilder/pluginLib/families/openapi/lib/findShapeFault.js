'use strict';

const isObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);

const expectedKindByKeyword = {
	properties: { isRight: isObject, kindText: 'an object' },
	definitions: { isRight: isObject, kindText: 'an object' },
	required: { isRight: Array.isArray, kindText: 'a list' },
	oneOf: { isRight: Array.isArray, kindText: 'a list' },
	anyOf: { isRight: Array.isArray, kindText: 'a list' },
	allOf: { isRight: Array.isArray, kindText: 'a list' },
};

// The door that every schema of a document passes, wherever it stands. What is inside may rely on these kinds.
const findShapeFault = ({ shape }) => {
	if (!isObject(shape)) {
		return 'this is not a schema';
	}
	const wrongKeyword = Object.keys(expectedKindByKeyword).find(
		(keywordName) => shape[keywordName] !== undefined && !expectedKindByKeyword[keywordName].isRight(shape[keywordName])
	);
	return wrongKeyword ? `${wrongKeyword} is not ${expectedKindByKeyword[wrongKeyword].kindText}` : '';
};

module.exports = { findShapeFault };
