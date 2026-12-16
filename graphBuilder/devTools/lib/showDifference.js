'use strict';

const { findDifference, subjectOfLine } = require('./blockDifference');

const longestShownValue = 160;

const shorten = (candidate) => {
	const text = candidate === undefined ? 'absent' : JSON.stringify(candidate);
	return text.length > longestShownValue ? `${text.slice(0, longestShownValue)}…` : text;
};

const countBy = (list, nameOf) => {
	const countByName = {};
	list.forEach((item) => {
		countByName[nameOf(item)] = (countByName[nameOf(item)] || 0) + 1;
	});
	return Object.entries(countByName).map(([name, count]) => `${name} ${count}`).join(', ');
};

const kindOfLine = (line) => (line.kind === 'node' ? line.properties.role : line.type || line.kind);

// The difference between two blocks, as lines to read.
const showDifference = ({ firstName, secondName, firstBuffer, secondBuffer, shownCount }) => {
	const { isSame, movedLine, changedList, onlyFirstList, onlySecondList } = findDifference({ firstBuffer, secondBuffer });

	const showLines = (blockName, lineList) =>
		lineList.length === 0
			? []
			: [
					`only in ${blockName}: ${lineList.length} (${countBy(lineList, kindOfLine)})`,
					...lineList.slice(0, shownCount).map((line) => `  ${subjectOfLine(line)} ${shorten(line.properties)}`),
				];

	const changedFieldNameList = changedList.flatMap(({ fieldList }) => fieldList.map(({ fieldName }) => fieldName));

	return {
		isSame,
		lineList: [
			...(movedLine
				? [
						`the same lines in another order, from line ${movedLine.lineNumber} on`,
						`  ${firstName}: ${movedLine.first}`,
						`  ${secondName}: ${movedLine.second}`,
					]
				: []),
			...(changedList.length > 0 ? [`changed: ${changedList.length} (${countBy(changedFieldNameList, (name) => name)})`] : []),
			...changedList.slice(0, shownCount).flatMap(({ subject, fieldList }) => [
				`  ${subject}`,
				...fieldList.map(
					({ fieldName, first, second }) =>
						`    ${fieldName}\n      ${firstName}: ${shorten(first)}\n      ${secondName}: ${shorten(second)}`
				),
			]),
			...showLines(firstName, onlyFirstList),
			...showLines(secondName, onlySecondList),
		],
	};
};

module.exports = { showDifference };
