'use strict';

// Prints a result on standard output: as JSON, or in lines a person can read.

const isNested = (value) => value !== null && typeof value === 'object';

// The store takes the first 8 characters of an ID back.
const shortenIds = (text) => text.replace(/\b([0-9a-f]{8})[0-9a-f]{56}\b/g, '$1');

// --------------------------------------------------
// A LIST, IN COLUMNS

// A manifest's member is described by its subject and its type. Its description says them again.
const leftOutNameListByList = { memberList: ['description'] };

// A list or an object inside a member is only counted. The JSON form has it whole.
const cellText = (value) => {
	if (value === undefined || value === null) {
		return '-';
	}
	return isNested(value) ? `(${Object.keys(value).length})` : shortenIds(String(value));
};

const toColumns = ({ listName, memberList }) => {
	const leftOutNameList = leftOutNameListByList[listName] || [];
	const columnNameList = [...new Set(memberList.flatMap((member) => Object.keys(member)))].filter(
		(name) => !leftOutNameList.includes(name),
	);
	const rowList = [columnNameList, ...memberList.map((member) => columnNameList.map((name) => cellText(member[name])))];
	const widthList = columnNameList.map((name, index) => Math.max(...rowList.map((row) => row[index].length)));
	return rowList.map((row) => row.map((cell, index) => cell.padEnd(widthList[index])).join('  ').trimEnd());
};

const listLines = ({ listName, memberList }) =>
	memberList.some(isNested) ? toColumns({ listName, memberList }) : memberList.map(cellText);

// --------------------------------------------------
// THE TWO FORMS

const toLines = ({ result, indent = '' }) =>
	Object.entries(result).flatMap(([name, value]) => {
		if (!isNested(value)) {
			return [`${indent}${name}: ${shortenIds(String(value))}`];
		}
		if (Array.isArray(value)) {
			const lineList = listLines({ listName: name, memberList: value });
			return [`${indent}${name}: ${value.length}`, ...lineList.map((line) => `${indent}    ${line}`)];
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
