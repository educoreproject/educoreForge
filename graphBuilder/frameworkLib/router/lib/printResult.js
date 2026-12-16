'use strict';

// Prints a result on standard output: as JSON, or in lines a person can read.

const isNested = (value) => value !== null && typeof value === 'object';

// An object in a list is one line, with lists and objects inside it left to the JSON form.
const oneLine = (value) =>
	isNested(value)
		? Object.entries(value)
				.filter(([, inner]) => !isNested(inner))
				.map(([name, inner]) => `${name} ${inner}`)
				.join(', ')
		: String(value);

const toLines = ({ result, indent = '' }) =>
	Object.entries(result).flatMap(([name, value]) => {
		if (!isNested(value)) {
			return [`${indent}${name}: ${value}`];
		}
		if (Array.isArray(value)) {
			return [`${indent}${name}: ${value.length}`, ...value.map((member) => `${indent}    ${oneLine(member)}`)];
		}
		return [`${indent}${name}:`, ...toLines({ result: value, indent: `${indent}    ` })];
	});

const formByName = {
	json: (result) => JSON.stringify(result, null, '\t'),
	text: (result) => toLines({ result }).join('\n'),
};

// The callback comes when everything is written: what is still on its way when a program ends is lost.
const printResult = ({ result, resultForm, outputStream }, callback) => {
	outputStream.write(`${formByName[resultForm](result)}\n`, (writeErr) => callback(writeErr ? writeErr.message : ''));
};

module.exports = { printResult };
