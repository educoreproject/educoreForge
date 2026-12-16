'use strict';

// Splits CSV text into records, by the rules of RFC 4180. A cell's text is never trimmed.
// A record's lineNumber is the line it starts on, because a quoted cell may hold line feeds.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// a quoted or a plain cell, and then what ends it
const cellPattern = /(?:"([^"]*(?:""[^"]*)*)"|([^",\r\n]*))(,|\r?\n|$)/y;

const countLines = (text) => text.split('\n').length - 1;

const moduleFunction =
	({ moduleName } = {}) =>
	({ csvText }) => {
		const recordList = [];
		let cellList = [];
		let position = 0;
		let lineNumber = 1;
		let startLineNumber = 1;
		let cellEnd = '';

		while (position < csvText.length || cellEnd === ',') {
			cellPattern.lastIndex = position;
			const cellMatch = cellPattern.exec(csvText);
			if (!cellMatch) {
				const shownText = JSON.stringify(csvText.slice(position, position + 40));
				return { err: `line ${lineNumber}: a cell that isn't CSV: ${shownText}` };
			}
			const [matchedText, quotedText, plainText] = cellMatch;
			cellEnd = cellMatch[3];
			cellList.push(quotedText === undefined ? plainText : quotedText.replaceAll('""', '"'));
			position += matchedText.length;
			lineNumber += countLines(matchedText);

			if (cellEnd !== ',') {
				recordList.push({ lineNumber: startLineNumber, cellList });
				cellList = [];
				startLineNumber = lineNumber;
			}
		}
		return { err: '', recordList };
	};

module.exports = moduleFunction({ moduleName });
