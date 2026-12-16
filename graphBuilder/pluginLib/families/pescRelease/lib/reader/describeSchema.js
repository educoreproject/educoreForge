'use strict';

// What one schema file says, from its tree: its namespace and prefixes, imports, annotations,
// comments, and definitions in the order they stand.

const { attributeOrNull, describeAnnotation, describeInlineType, describeTypeBody } = require('./describeTypeBody');

const namespacePattern = /^urn:org:pesc:(codes|core|sector|message):[^:]+:v\d+\.\d+\.\d+$/;

// --------------------------------------------------
// THE SCHEMA'S OWN ATTRIBUTES

const prefixPattern = /^xmlns(?::(.+))?$/;

const describeSchemaAttributes = ({ root }) => {
	const namespaceByPrefix = {};
	const schemaAttributes = {};
	Object.keys(root.attributes).forEach((attributeName) => {
		const prefixMatch = prefixPattern.exec(attributeName);
		if (prefixMatch) {
			// the default namespace has the empty prefix
			namespaceByPrefix[prefixMatch[1] || ''] = root.attributes[attributeName];
			return;
		}
		schemaAttributes[attributeName] = root.attributes[attributeName];
	});
	return { namespaceByPrefix, schemaAttributes };
};

// --------------------------------------------------
// DEFINITIONS

const kindByTag = {
	'xs:complexType': 'complexType',
	'xs:simpleType': 'simpleType',
	'xs:group': 'group',
	'xs:element': 'element',
};

const describeDefinition = ({ node, documentPosition }) => {
	const kind = kindByTag[node.tag];
	const isElement = kind === 'element';
	const { documentation, documentationValues } = describeAnnotation({ node });
	return {
		kind,
		name: node.attributes.name,
		documentPosition,
		documentation,
		// a type or a group has the whole list in its content
		documentationValues: isElement ? documentationValues : [],
		typeAsWritten: attributeOrNull({ node, attributeName: 'type' }),
		substitutionGroupAsWritten: attributeOrNull({ node, attributeName: 'substitutionGroup' }),
		abstractAsWritten: attributeOrNull({ node, attributeName: 'abstract' }),
		nillableAsWritten: attributeOrNull({ node, attributeName: 'nillable' }),
		content: isElement ? null : describeTypeBody({ node }),
		anonymousType: isElement ? describeInlineType({ node }) : null,
	};
};

// --------------------------------------------------
// THE FILE
// Imports and definitions share one numbering from 1. An annotation says which of them it follows.

const describeSchema = ({ root, commentBeforeRootList, commentAfterRootList }) => {
	const { targetNamespace } = root.attributes;
	const [, layer] = namespacePattern.exec(targetNamespace) || [];
	if (!layer) {
		return { err: `targetNamespace '${targetNamespace}' is not urn:org:pesc:<layer>:<name>:v<version>` };
	}

	const { namespaceByPrefix, schemaAttributes } = describeSchemaAttributes({ root });
	const unboundName = Object.keys(schemaAttributes).find((name) => name.includes(':') && !namespaceByPrefix[name.split(':')[0]]);
	if (unboundName) {
		return { err: `the file doesn't bind the prefix of the attribute '${unboundName}'` };
	}

	const imports = [];
	const definitions = [];
	const annotationList = [];
	root.children.forEach((node) => {
		const precedingCount = imports.length + definitions.length;
		if (node.tag === 'xs:annotation') {
			const { documentationValues } = describeAnnotation({ node });
			annotationList.push({ afterDocumentPosition: precedingCount, documentationValues });
			return;
		}
		const documentPosition = precedingCount + 1;
		if (node.tag === 'xs:import') {
			const schemaLocationAsWritten = attributeOrNull({ node, attributeName: 'schemaLocation' });
			imports.push({ namespaceAsWritten: node.attributes.namespace, schemaLocationAsWritten, documentPosition });
			return;
		}
		definitions.push(describeDefinition({ node, documentPosition }));
	});

	return {
		err: '',
		schema: {
			targetNamespace,
			layer,
			namespaceByPrefix,
			schemaAttributes,
			annotationList,
			commentList: [
				...commentBeforeRootList.map((text) => ({ placement: 'prolog', text })),
				...root.commentList.map(({ beforeChildIndex, text }) => ({
					placement: 'schema',
					beforeSchemaChildIndex: beforeChildIndex,
					text,
				})),
				...commentAfterRootList.map((text) => ({ placement: 'epilog', text })),
			],
			imports,
			definitions,
		},
	};
};

module.exports = { describeSchema };
