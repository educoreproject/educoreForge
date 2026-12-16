'use strict';

// Reads one line of a table: a header row, a data row, or a row that holds the table's notes.
//
//     <tr><th>Ref</th><th>Name</th></tr>
//     <tr><td>1.1</td><td>the <code>name</code></td></tr>
//     <tr><td colspan="2">NOTE 1—First. NOTE 2—Second.</td></tr>
//
// A cell's text is the publisher's, without the code marks. Any other markup is a fault, because
// the reader would have to guess what it means.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const rowPattern = /^<tr>((?:<(?:td|th)(?: colspan="\d+")?>.*?<\/(?:td|th)>)+)<\/tr>$/;
const noteRowPattern = /^<tr><td colspan="\d+">(NOTE.*)<\/td><\/tr>$/;
const cellPattern = /<(td|th)>(.*?)<\/\1>/g;
const noteStartPattern = /NOTE(?: (\d+))?—/;
const markupPattern = /[<>&]/;

const removeCodeMarks = (text) => text.replace(/<code>([^<]*)<\/code>/g, '$1');

const readNoteText = (text) => {
	const [, ...partList] = text.split(noteStartPattern);
	const noteList = [];
	for (let index = 0; index < partList.length; index += 2) {
		noteList.push({ noteNumber: partList[index] || '', noteText: partList[index + 1].trimEnd() });
	}
	return noteList;
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ lineText, lineNumber }) => {
		const [, noteRowText] = lineText.match(noteRowPattern) || [];
		if (noteRowText) {
			const noteList = readNoteText(removeCodeMarks(noteRowText));
			const isReadable = !noteList.some(({ noteText }) => markupPattern.test(noteText));
			return { rowKind: 'notes', noteList, faultList: isReadable ? [] : [`line ${lineNumber}: unknown markup in the notes`] };
		}

		const [, rowText = ''] = lineText.match(rowPattern) || [];
		const cellMatchList = [...rowText.matchAll(cellPattern)];
		const tagList = [...new Set(cellMatchList.map(([, tag]) => tag))];
		const isWholeRow = cellMatchList.map(([cellText]) => cellText).join('') === rowText;
		if (tagList.length !== 1 || !isWholeRow) {
			return { rowKind: 'unknown', cellList: [], faultList: [`line ${lineNumber}: not a row of cells: ${lineText}`] };
		}

		const cellList = cellMatchList.map(([, , cellText]) => removeCodeMarks(cellText));
		return {
			rowKind: tagList[0] === 'th' ? 'header' : 'data',
			cellList,
			faultList: cellList
				.filter((cellText) => markupPattern.test(cellText))
				.map((cellText) => `line ${lineNumber}: unknown markup in a cell: ${cellText}`),
		};
	};

module.exports = moduleFunction({ moduleName });
