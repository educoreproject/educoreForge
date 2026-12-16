'use strict';

// SIBLING CODE, ON PURPOSE. The educore website reads meaning addresses with its own parser
// (educore edc-uri). The two projects never load each other's code, so the rules are copied into
// meaningAddress.json. What this module accepts must be exactly what the website accepts.

// Reads a meaning (hub card) address into its three parts. The hub segment and the release segment
// were written by the hub's owner and are kept as they are written; the address signature is decoded,
// and must be written in its one right spelling. Gives { error, hubSegment, hubReleaseSegment, addressSignature }.

const {
	addressStart,
	curiePrefix,
	hubWord,
	literalCharacterList,
	forbiddenSegmentTextList,
	reservedWordList,
} = require('./meaningAddress.json');

const escapeForPattern = (text) => text.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
const segmentPatternText = `(?:[${escapeForPattern(literalCharacterList)}]|%[0-9A-F]{2})+`;
const meaningPathPattern = new RegExp(`^(${segmentPatternText})/${hubWord}/(${segmentPatternText})/(${segmentPatternText})$`);
const literalCharacterSet = new Set(literalCharacterList.split(''));
const curieStart = `${curiePrefix}:`;

const encodeSegment = (text) =>
	[...Buffer.from(text.normalize('NFC'), 'utf8')]
		.map((byte) => {
			const character = byte < 128 ? String.fromCharCode(byte) : '';
			return literalCharacterSet.has(character) ? character : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
		})
		.join('');

// A segment decodes only when its text encodes back to the same segment: one spelling for one value.
const decodeSegment = (segmentText) => {
	const byteList = [];
	for (let characterIndex = 0; characterIndex < segmentText.length; characterIndex++) {
		if (segmentText[characterIndex] === '%') {
			byteList.push(parseInt(segmentText.slice(characterIndex + 1, characterIndex + 3), 16));
			characterIndex += 2;
		} else {
			byteList.push(segmentText.charCodeAt(characterIndex));
		}
	}
	const text = Buffer.from(byteList).toString('utf8');
	if (forbiddenSegmentTextList.includes(text) || encodeSegment(text) !== segmentText) {
		return { error: `the segment ${segmentText} is not written in its one right spelling` };
	}
	return { error: '', text };
};

const pathOf = (address) => {
	if (typeof address !== 'string') {
		return '';
	}
	if (address.startsWith(addressStart)) {
		return address.slice(addressStart.length);
	}
	return address.startsWith(curieStart) ? address.slice(curieStart.length) : '';
};

const readMeaningAddress = ({ address }) => {
	const matched = meaningPathPattern.exec(pathOf(address));
	if (!matched) {
		return { error: `${address} is not a meaning address` };
	}
	const [, hubSegment, hubReleaseSegment, signatureText] = matched;
	const decoded = decodeSegment(signatureText);
	const reservedPart = [hubSegment, hubReleaseSegment, decoded.text].find((part) => reservedWordList.includes(part));
	if (decoded.error || reservedPart !== undefined) {
		return { error: `${address} is not a meaning address: ${decoded.error || `${reservedPart} is a reserved word`}` };
	}
	return { error: '', hubSegment, hubReleaseSegment, addressSignature: decoded.text };
};

module.exports = { readMeaningAddress };
