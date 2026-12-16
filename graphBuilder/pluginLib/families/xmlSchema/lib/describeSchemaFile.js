'use strict';

// One schema file as a tree of constructs:
//
//     { targetNamespace, namespaceByPrefix, schemaAttributeList, rootNode, prologCommentList, epilogCommentList }
//
// A node is { construct, localTag, locator, attributeList, children, commentList } and documentationText
// where it has any. A locator is /schema/complexType[2]/sequence[1]: it counts children with the same tag.
// schemaConstructs.json says which tags and attributes may stand where. Any other is a fault, so that
// nothing a publisher wrote is lost.

const { parseXmlTree } = require('../../../readers/lib/parseXmlTree');
const { splitName, findNamespaces } = require('./readNames');
const { schemaNamespace, valuePatternByAttribute, constructByTag, constructByName } = require('./schemaConstructs.json');

const listAttributes = ({ attributes }) =>
	Object.entries(attributes).map(([attributeName, attributeValue]) => ({ attributeName, attributeValue }));

const findPosition = ({ parentTag, attributes }) => {
	if (parentTag === undefined) {
		return 'document';
	}
	if (parentTag === 'schema') {
		return 'top';
	}
	return attributes.ref === undefined ? 'local' : 'withRef';
};

// --------------------------------------------------
// ONE TAG AND WHAT IS IN IT

const findNodeFaults = ({ xmlNode, construct, isSchemaTag }) => {
	if (!construct || !isSchemaTag) {
		return [`<${xmlNode.tag}> isn't known here`];
	}
	const { propertyByAttribute, requiredAttribute, holdsText } = constructByName[construct];
	const unknownNameList = propertyByAttribute
		? Object.keys(xmlNode.attributes).filter((attributeName) => !(attributeName in propertyByAttribute))
		: [];
	const wrongValueList = Object.entries(xmlNode.attributes).filter(([attributeName, value]) => {
		const valuePattern = valuePatternByAttribute[attributeName];
		return valuePattern && !new RegExp(valuePattern).test(value);
	});
	const isIncomplete = requiredAttribute && xmlNode.attributes[requiredAttribute] === undefined;
	return [
		...(isIncomplete ? [`<${xmlNode.tag}> has no '${requiredAttribute}'`] : []),
		...unknownNameList.map((attributeName) => `<${xmlNode.tag}> has the unknown attribute '${attributeName}'`),
		...wrongValueList.map(([attributeName, value]) => `<${xmlNode.tag}>: '${value}' is no value of '${attributeName}'`),
		...(!holdsText && xmlNode.text.trim() ? [`<${xmlNode.tag}> holds the text '${xmlNode.text.trim().slice(0, 60)}'`] : []),
		...(holdsText && xmlNode.children.length > 0 ? [`<${xmlNode.tag}> holds tags`] : []),
	];
};

const makeNodeDescriber = ({ namespaceByPrefix, faultList }) => {
	const describeNode = ({ xmlNode, parentTag, locator }) => {
		const { prefix, localName: localTag } = splitName(xmlNode.tag);
		const construct = constructByTag[localTag]?.[findPosition({ parentTag, attributes: xmlNode.attributes })];
		const nodeFaultList = findNodeFaults({
			xmlNode,
			construct,
			isSchemaTag: namespaceByPrefix[prefix] === schemaNamespace,
		});
		faultList.push(...nodeFaultList.map((fault) => `line ${xmlNode.line}: ${fault}`));

		const countByTag = {};
		const children = xmlNode.children.map((childXmlNode) => {
			const childTag = splitName(childXmlNode.tag).localName;
			countByTag[childTag] = (countByTag[childTag] || 0) + 1;
			return describeNode({
				xmlNode: childXmlNode,
				parentTag: localTag,
				locator: `${locator}/${childTag}[${countByTag[childTag]}]`,
			});
		});

		return {
			construct,
			localTag,
			locator,
			attributeList: listAttributes(xmlNode),
			children,
			...(construct && constructByName[construct].holdsText && { documentationText: xmlNode.text }),
			commentList: xmlNode.commentList,
		};
	};
	return { describeNode };
};

// --------------------------------------------------
// THE FILE

const describeSchemaFile = ({ xmlText }) => {
	const { err, root, commentBeforeRootList, commentAfterRootList } = parseXmlTree({ xmlText });
	if (err) {
		return { faultList: [err] };
	}

	const schemaAttributeList = listAttributes(root);
	const namespaceByPrefix = findNamespaces({ schemaAttributeList });
	const faultList = [];
	const { describeNode } = makeNodeDescriber({ namespaceByPrefix, faultList });
	const rootNode = describeNode({ xmlNode: root, locator: '/schema' });
	const { targetNamespace } = root.attributes;
	if (!targetNamespace) {
		faultList.push('it has no targetNamespace');
	}
	return {
		faultList,
		schema: {
			targetNamespace,
			namespaceByPrefix,
			schemaAttributeList,
			rootNode,
			prologCommentList: commentBeforeRootList,
			epilogCommentList: commentAfterRootList,
		},
	};
};

module.exports = { describeSchemaFile };
