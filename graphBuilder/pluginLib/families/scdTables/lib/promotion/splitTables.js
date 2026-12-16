'use strict';

// The tables of the document, for the comparison: { tableList, faultList }, a table being
//
//     { tableNumber, caption, headingText, headerList, rowList: [{ lineNumber, cellList }], noteList: [{ noteNumber, noteText }] }
//
// It doesn't use the forge's reader, so a mistake of that reader shows.

const headingPattern = /^#{2,4} (.+)$/;
const captionPattern = /^<p align="center"><strong>Table (\d+)—(.*)<\/strong><\/p>$/;
const noteLinePattern = /^> \*\*NOTE (\d+)\*\*—(.*)$/;
const noteRowPattern = /^<tr><td colspan="\d+">(NOTE.*)<\/td><\/tr>$/;
const noteStartPattern = /NOTE(?: (\d+))?—/;
const cellPattern = /<t[hd]>(.*?)<\/t[hd]>/g;

const removeCodeMarks = (text) => text.replace(/<\/?code>/g, '');

const splitNotes = (text) => {
	const [, ...partList] = text.split(noteStartPattern);
	return partList.flatMap((part, index) =>
		index % 2 === 0 ? [{ noteNumber: part || '', noteText: partList[index + 1].trimEnd() }] : []
	);
};

const splitTables = ({ sourceText }) => {
	const tableList = [];
	const faultList = [];
	let headingText = '';
	let table = null;

	const readRow = ({ lineText, lineNumber }) => {
		const [, notesText] = lineText.match(noteRowPattern) || [];
		const cellList = [...lineText.matchAll(cellPattern)].map(([, cellText]) => removeCodeMarks(cellText));
		if (!table) {
			faultList.push(`line ${lineNumber}: a row before the first caption`);
		} else if (notesText) {
			table.noteList.push(...splitNotes(removeCodeMarks(notesText)));
		} else if (!table.headerList) {
			table.headerList = cellList;
		} else {
			table.rowList.push({ lineNumber, cellList });
		}
	};

	sourceText.split('\n').forEach((lineText, lineIndex) => {
		const [, foundHeading] = lineText.match(headingPattern) || [];
		const [, tableNumber, caption] = lineText.match(captionPattern) || [];
		const [, noteNumber, noteText] = lineText.match(noteLinePattern) || [];

		if (foundHeading) {
			headingText = foundHeading;
		} else if (tableNumber) {
			table = { tableNumber: Number(tableNumber), caption, headingText, headerList: null, rowList: [], noteList: [] };
			tableList.push(table);
		} else if (lineText.startsWith('<tr>')) {
			readRow({ lineText, lineNumber: lineIndex + 1 });
		} else if (noteNumber && table) {
			table.noteList.push({ noteNumber, noteText });
		}
	});
	return { tableList, faultList };
};

module.exports = splitTables;
