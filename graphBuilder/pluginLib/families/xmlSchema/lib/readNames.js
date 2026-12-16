'use strict';

// An XML name in its two parts, and an attribute's value by its name.

const splitName = (writtenName) => {
	const colonIndex = writtenName.indexOf(':');
	return { prefix: writtenName.slice(0, Math.max(colonIndex, 0)), localName: writtenName.slice(colonIndex + 1) };
};

const attributeOf = (node, attributeName) =>
	node.attributeList.find((attribute) => attribute.attributeName === attributeName)?.attributeValue;

module.exports = { splitName, attributeOf };
