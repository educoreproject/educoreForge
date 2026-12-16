'use strict';

// Compares a schema's tree with xsdConstructs.json, the constructs this family reads. Whatever isn't
// in that table would be dropped in silence, so each is a fault that says where it stands. The modules
// that describe the tree afterwards trust it.

const { constructByName } = require('./xsdConstructs.json');

const atLine = ({ node }) => `line ${node.line}, ${node.tag}`;

const findAttributeFaults = ({ node, construct }) => {
	const { requiredAttributeList, optionalAttributeList } = construct;
	const writtenNameList = Object.keys(node.attributes);
	const missingFaultList = requiredAttributeList
		.filter((attributeName) => !writtenNameList.includes(attributeName))
		.map((attributeName) => `${atLine({ node })}: no attribute '${attributeName}'`);
	if (optionalAttributeList === 'any') {
		return missingFaultList;
	}
	const knownNameList = [...requiredAttributeList, ...optionalAttributeList];
	return writtenNameList
		.filter((attributeName) => !knownNameList.includes(attributeName))
		.map((attributeName) => `${atLine({ node })}: attribute '${attributeName}' is unknown here`)
		.concat(missingFaultList);
};

const findTextFaults = ({ node, construct }) =>
	construct.holdsText || node.text.trim() === '' ? [] : [`${atLine({ node })}: text '${node.text.trim()}' is unknown here`];

const findCommentFaults = ({ node, construct }) => {
	if (construct.commentMayPrecedeList === 'any') {
		return [];
	}
	return node.commentList
		.filter(({ beforeChildIndex }) => {
			const nextNode = node.children[beforeChildIndex];
			return !nextNode || !construct.commentMayPrecedeList.includes(nextNode.tag);
		})
		.map(({ text }) => `${atLine({ node })}: comment '${text.trim()}' stands where none is read`);
};

const findRepeatFaults = ({ node, construct }) =>
	construct.atMostOneOfList
		.map((tagList) => node.children.filter(({ tag }) => tagList.includes(tag)))
		.filter((repeatedNodeList) => repeatedNodeList.length > 1)
		.map(([, secondNode]) => `${atLine({ node: secondNode })}: a second one in the ${node.tag} of line ${node.line}`);

const findFaultsBelow = ({ node, constructName }) => {
	const construct = constructByName[constructName];
	const childFaultList = node.children.flatMap((childNode) => {
		const childConstructName = construct.constructByChildTag[childNode.tag];
		return childConstructName
			? findFaultsBelow({ node: childNode, constructName: childConstructName })
			: [`${atLine({ node: childNode })}: unknown in the ${node.tag} of line ${node.line}`];
	});
	return [
		...findAttributeFaults({ node, construct }),
		...findTextFaults({ node, construct }),
		...findCommentFaults({ node, construct }),
		...findRepeatFaults({ node, construct }),
		...childFaultList,
	];
};

const findUnknownConstructs = ({ root }) =>
	root.tag === 'xs:schema'
		? findFaultsBelow({ node: root, constructName: 'schema' })
		: [`${atLine({ node: root })}: the file's element is not xs:schema`];

module.exports = { findUnknownConstructs };
