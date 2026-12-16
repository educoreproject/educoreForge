'use strict';

// Gives the lines of a text one at a time, without ever making the whole text a string.

const lineFeed = 10;

const forEachLine = ({ textBuffer, onLine }) => {
	let lineStart = 0;
	let lineNumber = 0;
	while (lineStart < textBuffer.length) {
		const foundAt = textBuffer.indexOf(lineFeed, lineStart);
		const lineEnd = foundAt === -1 ? textBuffer.length : foundAt;
		lineNumber += 1;
		onLine({ lineText: textBuffer.toString('utf8', lineStart, lineEnd), lineNumber });
		lineStart = lineEnd + 1;
	}
	return { lineCount: lineNumber };
};

module.exports = { forEachLine };
