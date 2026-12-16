'use strict';

// Walks through the units of one MetaEd text. After the first fault every take gives an empty text,
// so whoever uses it can go on to its end and ask for the fault there.

const makeUnitReader = ({ unitList, fileName }) => {
	let position = 0;
	let fault = '';

	const next = () => unitList[position] || { kind: 'end', text: 'the end', lineNumber: unitList.at(-1)?.lineNumber };
	const noteFault = (expected) => {
		fault = fault || `${fileName}, line ${next().lineNumber}: expected ${expected}, found ${next().text.slice(0, 60)}`;
	};

	const takeIf = (kind) => (next().kind === kind ? unitList[position++].text : undefined);
	const take = (kind) => {
		const text = takeIf(kind);
		if (text === undefined) {
			noteFault(`a ${kind}`);
		}
		return text ?? '';
	};

	// The longest phrase that fits: 'is optional collection' isn't 'is optional'.
	const takePhrase = (entryByPhrase) => {
		const wordCounts = Object.keys(entryByPhrase).map((phrase) => phrase.split(' ').length);
		for (let count = Math.max(...wordCounts); count > 0; count--) {
			const foundList = unitList.slice(position, position + count);
			const phrase = foundList.map(({ text }) => text).join(' ');
			if (foundList.every(({ kind }) => kind === 'word') && Object.hasOwn(entryByPhrase, phrase)) {
				position += foundList.length;
				return entryByPhrase[phrase];
			}
		}
		return undefined;
	};

	return {
		...{ take, takeIf, takePhrase, noteFault },
		isDone: () => Boolean(fault) || position >= unitList.length,
		lineNumber: () => next().lineNumber,
		fault: () => fault,
	};
};

module.exports = { makeUnitReader };
