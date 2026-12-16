'use strict';

// An XML name in its two parts, an attribute's value by its name, and what a schema's prefixes mean.

const { namespaceByPrefixAlways } = require('./schemaConstructs.json');

const splitName = (writtenName) => {
	const colonIndex = writtenName.indexOf(':');
	return { prefix: writtenName.slice(0, Math.max(colonIndex, 0)), localName: writtenName.slice(colonIndex + 1) };
};

const attributeOf = (node, attributeName) =>
	node.attributeList.find((attribute) => attribute.attributeName === attributeName)?.attributeValue;

// { prefix: namespace }. The default namespace has the empty prefix.
const findNamespaces = ({ schemaAttributeList }) => ({
	...namespaceByPrefixAlways,
	...Object.fromEntries(
		schemaAttributeList
			.map(({ attributeName, attributeValue }) => [/^xmlns(?::(.+))?$/.exec(attributeName), attributeValue])
			.filter(([prefixMatch]) => prefixMatch)
			.map(([prefixMatch, namespace]) => [prefixMatch[1] || '', namespace]),
	),
});

module.exports = { splitName, attributeOf, findNamespaces };
