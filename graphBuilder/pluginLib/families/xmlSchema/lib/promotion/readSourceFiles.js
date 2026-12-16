'use strict';

// What the publisher's files say, as statements. It reads the bare XML tree, and not what the forge made
// of it: whatever the forge overlooks must show as lost.

const { parseXmlTree } = require('../../../../readers/lib/parseXmlTree');
const { splitName } = require('../readNames');

const addFileStatements = ({ statements, filePath, tree }) => {
	const visitTag = ({ xmlNode, locator }) => {
		const localTag = splitName(xmlNode.tag).localName;
		const attributeList = Object.entries(xmlNode.attributes).map(([attributeName, attributeValue]) => ({
			attributeName,
			attributeValue,
		}));
		const textFields = localTag === 'documentation' ? { documentationText: xmlNode.text } : { strayText: xmlNode.text.trim() };
		statements.addTag(
			{ filePath, locator, localTag, attributeList, ...textFields },
			{ sourceLocation: `${filePath}:${xmlNode.line}` },
		);
		xmlNode.commentList.forEach(({ beforeChildIndex, text }, commentIndex) =>
			statements.addComment({ filePath, locator, commentIndex, commentPlace: beforeChildIndex, commentText: text }),
		);

		const countByTag = {};
		xmlNode.children.forEach((childXmlNode) => {
			const childTag = splitName(childXmlNode.tag).localName;
			countByTag[childTag] = (countByTag[childTag] || 0) + 1;
			visitTag({ xmlNode: childXmlNode, locator: `${locator}/${childTag}[${countByTag[childTag]}]` });
		});
	};

	const addOuterComments = ({ commentList, commentPlace }) =>
		commentList.forEach((commentText, commentIndex) =>
			statements.addComment({ filePath, locator: '/', commentIndex, commentPlace, commentText }),
		);

	statements.addFile({ filePath });
	addOuterComments({ commentList: tree.commentBeforeRootList, commentPlace: 'prolog' });
	visitTag({ xmlNode: tree.root, locator: '/schema' });
	addOuterComments({ commentList: tree.commentAfterRootList, commentPlace: 'epilog' });
};

const makeReadSourceFiles = ({ collectStatements }) => ({ schemaTextList, excludedPathList }) => {
	const statements = collectStatements();
	const { statementByKey, faultList } = statements;

	schemaTextList.forEach(({ filePath, xmlText }) => {
		const { err, ...tree } = parseXmlTree({ xmlText });
		if (err) {
			faultList.push(`${filePath} ${err}`);
			return;
		}
		addFileStatements({ statements, filePath, tree });
	});
	excludedPathList.forEach((filePath) => statements.addFile({ filePath }, { omittedKind: 'excludedSchemaFile' }));

	return { statementByKey, faultList };
};

module.exports = makeReadSourceFiles;
