'use strict';

// Parses JSON text: { err, document }
//
// JSON.parse keeps the last of two equal names in one object and drops the first without a word.
// Here that is an error, because something the publisher wrote would be lost.

const decodeName = (writtenName) => (writtenName.includes('\\') ? JSON.parse(`"${writtenName}"`) : writtenName);

const isEscaped = ({ jsonText, quoteIndex }) => {
	let backslashCount = 0;
	while (jsonText[quoteIndex - 1 - backslashCount] === '\\') {
		backslashCount += 1;
	}
	return backslashCount % 2 === 1;
};

const findClosingQuote = ({ jsonText, openingIndex }) => {
	let quoteIndex = jsonText.indexOf('"', openingIndex + 1);
	while (isEscaped({ jsonText, quoteIndex })) {
		quoteIndex = jsonText.indexOf('"', quoteIndex + 1);
	}
	return quoteIndex;
};

// The text is one that JSON.parse has accepted, and in such a text a string with a colon after it is
// always a name. One expression for a whole string would be shorter, but it fails on a very long one.
const findRepeatedName = ({ jsonText }) => {
	const openObjectList = [];
	const nextPiece = /[{}"]/g;
	const colonAfterSpaces = /\s*:/y;
	let found = nextPiece.exec(jsonText);
	while (found) {
		const { 0: piece, index } = found;
		if (piece === '{') {
			openObjectList.push(new Set());
		} else if (piece === '}') {
			openObjectList.pop();
		} else {
			const closingIndex = findClosingQuote({ jsonText, openingIndex: index });
			nextPiece.lastIndex = closingIndex + 1;
			colonAfterSpaces.lastIndex = closingIndex + 1;
			if (colonAfterSpaces.test(jsonText)) {
				const name = decodeName(jsonText.slice(index + 1, closingIndex));
				const nameSet = openObjectList.at(-1);
				if (nameSet.has(name)) {
					return { name, index };
				}
				nameSet.add(name);
			}
		}
		found = nextPiece.exec(jsonText);
	}
	return undefined;
};

const parseJson = ({ jsonText }) => {
	let document;
	try {
		document = JSON.parse(jsonText);
	} catch (parseError) {
		return { err: parseError.message };
	}
	const repeated = findRepeatedName({ jsonText });
	if (repeated) {
		const lineNumber = jsonText.slice(0, repeated.index).split('\n').length;
		return { err: `line ${lineNumber}: the name "${repeated.name}" stands twice in one object` };
	}
	return { err: '', document };
};

module.exports = { parseJson };
