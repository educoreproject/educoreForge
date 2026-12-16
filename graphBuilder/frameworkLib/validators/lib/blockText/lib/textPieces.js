'use strict';

// Collects lines into one Buffer and its sha256. The text of a large block doesn't fit in one
// JavaScript string, so it is turned into bytes a piece at a time.

const crypto = require('crypto');

const pieceCharacterCount = 4 * 1024 * 1024;

const startText = () => {
	const hash = crypto.createHash('sha256');
	const pieceList = [];
	let openLineList = [];
	let openCharacterCount = 0;

	const closePiece = () => {
		const piece = Buffer.from(openLineList.join(''), 'utf8');
		hash.update(piece);
		pieceList.push(piece);
		openLineList = [];
		openCharacterCount = 0;
	};

	const addLine = (line) => {
		const lineText = `${JSON.stringify(line)}\n`;
		openLineList.push(lineText);
		openCharacterCount += lineText.length;
		if (openCharacterCount >= pieceCharacterCount) {
			closePiece();
		}
	};

	const finishText = () => {
		closePiece();
		return { textBuffer: Buffer.concat(pieceList), textHash: hash.digest('hex') };
	};

	return { addLine, finishText };
};

module.exports = { startText };
