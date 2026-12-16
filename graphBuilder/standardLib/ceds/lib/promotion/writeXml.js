'use strict';

const escapeText = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
const escapeAttribute = (text) => escapeText(text).replace(/"/g, '&quot;');

const addElement = ({ element, indent, lineList }) => {
	const { tag, attributes, children, text } = element;
	const attributeText = Object.entries(attributes)
		.map(([attributeName, attributeValue]) => ` ${attributeName}="${escapeAttribute(attributeValue)}"`)
		.join('');
	if (children.length > 0) {
		lineList.push(`${indent}<${tag}${attributeText}>`);
		children.forEach((child) => addElement({ element: child, indent: `${indent}\t`, lineList }));
		lineList.push(`${indent}</${tag}>`);
		return;
	}
	lineList.push(text === '' ? `${indent}<${tag}${attributeText}/>` : `${indent}<${tag}${attributeText}>${escapeText(text)}</${tag}>`);
};

// The text of a tree in the shape that readXml gives.
const writeXml = ({ root }) => {
	const lineList = ["<?xml version='1.0' encoding='UTF-8'?>"];
	addElement({ element: root, indent: '', lineList });
	return `${lineList.join('\n')}\n`;
};

module.exports = { writeXml };
