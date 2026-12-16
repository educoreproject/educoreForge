'use strict';

// Compares two lines by the fields that a specification names, such as fromRef.id.

const { compareText } = require('../../blockText/lib/lineOrder');

const makeLineComparer = ({ sortKeyList }) => {
	const pathList = sortKeyList.map((sortName) => sortName.split('.'));
	const readField = (line, fieldPath) => fieldPath.reduce((value, fieldName) => value[fieldName], line);

	return (firstLine, secondLine) => {
		const decidingPath = pathList.find(
			(fieldPath) => readField(firstLine, fieldPath) !== readField(secondLine, fieldPath),
		);
		return decidingPath ? compareText(readField(firstLine, decidingPath), readField(secondLine, decidingPath)) : 0;
	};
};

module.exports = { makeLineComparer };
