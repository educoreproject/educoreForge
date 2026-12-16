'use strict';

// Says what is wrong with a name the program doesn't know, and which one was probably meant.

const mostMistakes = 2;

// How many letters must be added, left out or changed to make one name of the other. Two that have
// changed places count as two.
const countMistakes = (left, right) => {
	let row = Array.from({ length: right.length + 1 }, (unused, index) => index);
	[...left].forEach((letter, leftIndex) => {
		const nextRow = [leftIndex + 1];
		[...right].forEach((otherLetter, index) => {
			const changed = row[index] + (letter === otherLetter ? 0 : 1);
			nextRow.push(Math.min(changed, row[index + 1] + 1, nextRow[index] + 1));
		});
		row = nextRow;
	});
	return row[right.length];
};

const findMeant = ({ name, knownNameList }) =>
	knownNameList.find(
		(knownName) =>
			knownName.toLowerCase() === name.toLowerCase() || countMistakes(name, knownName) <= mostMistakes,
	) || knownNameList.find((knownName) => knownName.startsWith(name));

const explainUnknownSwitch = ({ name, switchNameList, valueNameList }) => {
	const fault = `there is no switch -${name}`;
	if (valueNameList.includes(name)) {
		return `${fault}. It is a value, with two hyphens: --${name}=`;
	}
	const meantName = findMeant({ name, knownNameList: switchNameList });
	return meantName ? `${fault}. Did you mean -${meantName}` : fault;
};

const explainUnknownValue = ({ name, switchNameList, valueNameList }) => {
	const fault = `there is no value --${name}`;
	const meantName = findMeant({ name, knownNameList: valueNameList });
	if (meantName) {
		return `${fault}. Did you mean --${meantName}`;
	}
	return switchNameList.includes(name) ? `${fault}. It is a switch, with one hyphen: -${name}` : fault;
};

module.exports = { explainUnknownSwitch, explainUnknownValue };
