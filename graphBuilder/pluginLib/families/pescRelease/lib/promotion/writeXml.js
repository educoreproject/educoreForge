'use strict';

// XML text from its parts. An attribute without a value isn't written.

const escapeText = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// a line end in an attribute would be read as a space
const escapeAttribute = (text) =>
	escapeText(text).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;').replace(/\t/g, '&#9;');

const writeTag = ({ tag, attributes = {}, inner = '' }) => {
	const attributeText = Object.entries(attributes)
		.filter(([, value]) => value !== undefined && value !== null)
		.map(([name, value]) => ` ${name}="${escapeAttribute(String(value))}"`)
		.join('');
	return inner === '' ? `<${tag}${attributeText}/>` : `<${tag}${attributeText}>${inner}</${tag}>`;
};

const writeComment = (text) => `<!--${text}-->`;

module.exports = { escapeText, writeTag, writeComment };
