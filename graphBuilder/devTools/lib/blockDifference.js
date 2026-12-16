'use strict';

const crypto = require('crypto');
const { forEachLine } = require('../../frameworkLib/validators/lib/blockText/lib/forEachLine');

// What a line is about: a node by its ID, an edge by its type and ends.
const subjectOfLine = (line) => {
	const subjectByKind = {
		header: () => 'header',
		node: () => `node ${line.stableId}`,
		edge: () => `edge ${line.fromRef.id} ${line.type} ${line.toRef.id}`,
	};
	return subjectByKind[line.kind]();
};

const hashLine = (lineText) => crypto.createHash('sha1').update(lineText).digest('base64');

const countLines = (textBuffer) => {
	const countByHash = new Map();
	forEachLine({
		textBuffer,
		onLine: ({ lineText }) => {
			const lineHash = hashLine(lineText);
			countByHash.set(lineHash, (countByHash.get(lineHash) || 0) + 1);
		},
	});
	return countByHash;
};

// Takes one off the count for each line met, so that a line is missing as often as it is there too many times.
const linesMissingFrom = ({ textBuffer, otherBuffer }) => {
	const countByHash = countLines(otherBuffer);
	const lineList = [];
	forEachLine({
		textBuffer,
		onLine: ({ lineText }) => {
			const lineHash = hashLine(lineText);
			const leftCount = countByHash.get(lineHash) || 0;
			if (leftCount === 0) {
				lineList.push(JSON.parse(lineText));
				return;
			}
			countByHash.set(lineHash, leftCount - 1);
		},
	});
	return lineList;
};

const lineHashesOf = (textBuffer) => {
	const hashList = [];
	forEachLine({ textBuffer, onLine: ({ lineText }) => hashList.push(hashLine(lineText)) });
	return hashList;
};

const lineTextAt = ({ textBuffer, wantedNumber }) => {
	let wantedText;
	forEachLine({
		textBuffer,
		onLine: ({ lineText, lineNumber }) => {
			wantedText = lineNumber === wantedNumber ? lineText : wantedText;
		},
	});
	return wantedText;
};

const findFirstMovedLine = ({ firstBuffer, secondBuffer }) => {
	const secondHashList = lineHashesOf(secondBuffer);
	const lineIndex = lineHashesOf(firstBuffer).findIndex((lineHash, index) => lineHash !== secondHashList[index]);
	const wantedNumber = lineIndex + 1;
	return {
		lineNumber: wantedNumber,
		first: lineTextAt({ textBuffer: firstBuffer, wantedNumber }),
		second: lineTextAt({ textBuffer: secondBuffer, wantedNumber }),
	};
};

// The fields of a line that differ, a property by its own name.
const flatFields = (line) => ({ ...line, properties: undefined, ...line.properties });

const differingNames = ({ firstLine, secondLine }) => {
	const first = flatFields(firstLine);
	const second = flatFields(secondLine);
	return [...new Set([...Object.keys(first), ...Object.keys(second)])].filter(
		(fieldName) => JSON.stringify(first[fieldName]) !== JSON.stringify(second[fieldName])
	);
};

const groupBySubject = (lineList) => {
	const linesBySubject = new Map();
	lineList.forEach((line) => {
		const subject = subjectOfLine(line);
		linesBySubject.set(subject, [...(linesBySubject.get(subject) || []), line]);
	});
	return linesBySubject;
};

// The lines that only one of two blocks has. Two lines about the same thing are one change, with the fields that differ.
const findDifference = ({ firstBuffer, secondBuffer }) => {
	const firstBySubject = groupBySubject(linesMissingFrom({ textBuffer: firstBuffer, otherBuffer: secondBuffer }));
	const secondBySubject = groupBySubject(linesMissingFrom({ textBuffer: secondBuffer, otherBuffer: firstBuffer }));
	const isPaired = (subject) =>
		firstBySubject.has(subject) &&
		secondBySubject.has(subject) &&
		firstBySubject.get(subject).length === 1 &&
		secondBySubject.get(subject).length === 1;

	const unpairedLines = (linesBySubject) =>
		[...linesBySubject].filter(([subject]) => !isPaired(subject)).flatMap(([, lineList]) => lineList);

	const isSame = firstBuffer.equals(secondBuffer);
	const isOnlyOrder = !isSame && firstBySubject.size + secondBySubject.size === 0;

	return {
		isSame,
		movedLine: isOnlyOrder ? findFirstMovedLine({ firstBuffer, secondBuffer }) : null,
		changedList: [...firstBySubject.keys()].filter(isPaired).map((subject) => {
			const [firstLine] = firstBySubject.get(subject);
			const [secondLine] = secondBySubject.get(subject);
			const first = flatFields(firstLine);
			const second = flatFields(secondLine);
			return {
				subject,
				fieldList: differingNames({ firstLine, secondLine }).map((fieldName) => ({
					fieldName,
					first: first[fieldName],
					second: second[fieldName],
				})),
			};
		}),
		onlyFirstList: unpairedLines(firstBySubject),
		onlySecondList: unpairedLines(secondBySubject),
	};
};

module.exports = { findDifference, subjectOfLine };
