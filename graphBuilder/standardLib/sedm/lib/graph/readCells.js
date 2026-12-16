'use strict';

// Reads the cells of one kind of column: what is around a text is no part of it.

const readText = (cellText) => cellText.trim();

// One entry a line. The last line may end with a line feed of its own.
const readLines = (cellText) =>
	cellText.trim() === ''
		? []
		: cellText
				.trimEnd()
				.split('\n')
				.map((line) => line.trim());

// "AUT - Autism" is the code AUT with the name Autism. A line without a dash is both.
const readOption = ({ line, optionLinePattern }) => {
	const [, code = line, name = line] = line.match(new RegExp(optionLinePattern)) || [];
	return { code: code.trim(), name: name.trim() };
};

module.exports = { readText, readLines, readOption };
