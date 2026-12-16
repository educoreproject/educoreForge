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

const hashesOf = (textBuffer) => {
	const hashSet = new Set();
	forEachLine({ textBuffer, onLine: ({ lineText }) => hashSet.add(hashLine(lineText)) });
	return hashSet;
};

const linesMissingFrom = ({ textBuffer, hashSet }) => {
	const lineList = [];
	forEachLine({
		textBuffer,
		onLine: ({ lineText }) => {
			if (!hashSet.has(hashLine(lineText))) {
				lineList.push(JSON.parse(lineText));
			}
		},
	});
	return lineList;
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
	const firstBySubject = groupBySubject(linesMissingFrom({ textBuffer: firstBuffer, hashSet: hashesOf(secondBuffer) }));
	const secondBySubject = groupBySubject(linesMissingFrom({ textBuffer: secondBuffer, hashSet: hashesOf(firstBuffer) }));
	const isPaired = (subject) =>
		firstBySubject.has(subject) &&
		secondBySubject.has(subject) &&
		firstBySubject.get(subject).length === 1 &&
		secondBySubject.get(subject).length === 1;

	const unpairedLines = (linesBySubject) =>
		[...linesBySubject].filter(([subject]) => !isPaired(subject)).flatMap(([, lineList]) => lineList);

	return {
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
