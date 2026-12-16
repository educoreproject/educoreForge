'use strict';

// What an xs:complexType, xs:simpleType or xs:group says: its documentation, derivation, elements,
// attributes and the order its elements stand in. Values are as they are written: no reference is
// resolved, and an absent attribute is null.
//
// The names in these objects are part of every definitionDigest in the graph. Renaming one, or adding
// one, changes the digests.

const attributeOrNull = ({ node, attributeName }) => {
	const writtenValue = node.attributes[attributeName];
	return writtenValue === undefined ? null : writtenValue;
};

const localTag = ({ tag }) => tag.replace(/^xs:/, '');

const describeAnnotation = ({ node }) => {
	const annotationNode = node.tag === 'xs:annotation' ? node : node.children.find(({ tag }) => tag === 'xs:annotation');
	const documentationValues = annotationNode ? annotationNode.children.map(({ text }) => text) : [];
	return { documentation: documentationValues.length ? documentationValues[0] : '', documentationValues };
};

const describeOccurs = ({ node }) => ({
	minOccursAsWritten: attributeOrNull({ node, attributeName: 'minOccurs' }),
	maxOccursAsWritten: attributeOrNull({ node, attributeName: 'maxOccurs' }),
});

// --------------------------------------------------
// ELEMENTS AND ATTRIBUTES

const describeInlineType = ({ node }) => {
	const typeNode = node.children.find(({ tag }) => ['xs:complexType', 'xs:simpleType'].includes(tag));
	return typeNode ? { typeVariety: localTag(typeNode), body: describeTypeBody({ node: typeNode }) } : null;
};

const describeLocalElement = ({ node, sequencePosition, precedingCommentValues }) => ({
	name: node.attributes.name,
	typeAsWritten: attributeOrNull({ node, attributeName: 'type' }),
	...describeOccurs({ node }),
	nillableAsWritten: attributeOrNull({ node, attributeName: 'nillable' }),
	formAsWritten: attributeOrNull({ node, attributeName: 'form' }),
	fixedAsWritten: attributeOrNull({ node, attributeName: 'fixed' }),
	defaultAsWritten: attributeOrNull({ node, attributeName: 'default' }),
	...describeAnnotation({ node }),
	sequencePosition,
	anonymousType: describeInlineType({ node }),
	precedingCommentValues,
});

const describeAttribute = ({ node, attributePosition }) => ({
	name: node.attributes.name,
	typeAsWritten: attributeOrNull({ node, attributeName: 'type' }),
	useAsWritten: attributeOrNull({ node, attributeName: 'use' }),
	...describeAnnotation({ node }),
	attributePosition,
	anonymousType: describeInlineType({ node }),
});

// --------------------------------------------------
// THE CONTENT MODEL
// The elements of nested compositors are one flat list, numbered from 1. The shape keeps the nesting,
// and points at an element by its number.

const describeCompositor = ({ node, elements }) => {
	const describeParticleByTag = {
		'xs:element': (childNode, childIndex) => {
			const sequencePosition = elements.length + 1;
			const precedingCommentValues = node.commentList
				.filter(({ beforeChildIndex }) => beforeChildIndex === childIndex)
				.map(({ text }) => text);
			elements.push(describeLocalElement({ node: childNode, sequencePosition, precedingCommentValues }));
			return { element: sequencePosition };
		},
		'xs:sequence': (childNode) => describeCompositor({ node: childNode, elements }),
		'xs:choice': (childNode) => describeCompositor({ node: childNode, elements }),
		'xs:group': (childNode) => ({ groupRef: childNode.attributes.ref, ...describeOccurs({ node: childNode }) }),
		'xs:any': (childNode) => ({
			any: {
				namespaceAsWritten: attributeOrNull({ node: childNode, attributeName: 'namespace' }),
				processContents: attributeOrNull({ node: childNode, attributeName: 'processContents' }),
				...describeOccurs({ node: childNode }),
			},
		}),
	};
	return {
		compositor: localTag(node),
		...describeOccurs({ node }),
		particles: node.children.map((childNode, childIndex) => describeParticleByTag[childNode.tag](childNode, childIndex)),
	};
};

// --------------------------------------------------
// THE DERIVATION

const describeDerivation = ({ node, contentStyle }) => {
	const facets = {};
	const enumerationValues = [];
	// of a derivation's children, only codes and facets have a value
	node.children
		.filter(({ attributes }) => attributes.value !== undefined)
		.forEach((childNode) => {
			if (childNode.tag === 'xs:enumeration') {
				enumerationValues.push({ value: childNode.attributes.value, ...describeAnnotation({ node: childNode }) });
				return;
			}
			facets[localTag(childNode)] = childNode.attributes.value;
		});
	return {
		variety: localTag(node),
		contentStyle,
		baseAsWritten: node.attributes.base,
		...describeAnnotation({ node }),
		facets,
		enumerationValues,
	};
};

const findDerivation = ({ node }) => {
	if (node.tag === 'xs:simpleType') {
		return { derivationNode: node.children.find(({ tag }) => tag === 'xs:restriction'), contentStyle: 'simpleType' };
	}
	const wrapperNode = node.children.find(({ tag }) => ['xs:simpleContent', 'xs:complexContent'].includes(tag));
	return wrapperNode ? { derivationNode: wrapperNode.children[0], contentStyle: localTag(wrapperNode) } : {};
};

// --------------------------------------------------
// THE WHOLE BODY

const describeTypeBody = ({ node }) => {
	const { derivationNode, contentStyle } = findDerivation({ node });
	// a derived type's content model stands in its derivation; its attributes may stand in either
	const memberNodeList = [...node.children, ...(derivationNode ? derivationNode.children : [])];
	const compositorNode = memberNodeList.find(({ tag }) => ['xs:sequence', 'xs:choice'].includes(tag));
	const elements = [];
	return {
		...describeAnnotation({ node }),
		derivations: derivationNode ? [describeDerivation({ node: derivationNode, contentStyle })] : [],
		contentModelShape: compositorNode ? describeCompositor({ node: compositorNode, elements }) : null,
		elements,
		attributes: memberNodeList
			.filter(({ tag }) => tag === 'xs:attribute')
			.map((attributeNode, attributeIndex) =>
				describeAttribute({ node: attributeNode, attributePosition: attributeIndex + 1 }),
			),
	};
};

module.exports = { attributeOrNull, describeAnnotation, describeInlineType, describeTypeBody };
