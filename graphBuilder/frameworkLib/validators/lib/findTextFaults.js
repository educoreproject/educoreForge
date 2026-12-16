'use strict';

// What is wrong with a block's text as a whole, before any line of it is read. The text can be too
// long for one string, so these questions are asked of its bytes.

const { isUtf8 } = require('buffer');

const byteOrderMark = Buffer.from([0xef, 0xbb, 0xbf]);

const questionList = [
	{ isFault: (textBuffer) => !isUtf8(textBuffer), detail: 'It is not UTF-8.' },
	{ isFault: (textBuffer) => textBuffer.subarray(0, 3).equals(byteOrderMark), detail: 'It begins with a byte-order mark.' },
	{ isFault: (textBuffer) => textBuffer.includes('\r'), detail: 'It has a carriage return.' },
	{
		isFault: (textBuffer) => textBuffer.subarray(0, 1).equals(Buffer.from('\n')) || textBuffer.includes('\n\n'),
		detail: 'It has a blank line.',
	},
	{ isFault: (textBuffer) => !textBuffer.subarray(-1).equals(Buffer.from('\n')), detail: 'It does not end with a line feed.' },
];

const findTextFaults = ({ blockBuffer }) =>
	blockBuffer.length === 0
		? ['It is empty.']
		: questionList.filter(({ isFault }) => isFault(blockBuffer)).map(({ detail }) => detail);

module.exports = { findTextFaults };
