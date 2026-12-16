'use strict';

// What a question wording promises beyond the fields of its results: each number stands for a card,
// and each candidate is under one number.

const { findRepeated } = require('./lib/findRepeated');

const writeQuestion = ({ request: { candidateList }, result: { question } }) => {
	const { cardByNumber, stableIdListByNumber } = question;
	const numberList = [...new Set([...Object.keys(cardByNumber), ...Object.keys(stableIdListByNumber)])];
	const placedList = Object.values(stableIdListByNumber).flat();
	const placed = new Set(placedList);
	const asked = new Set(candidateList.map(({ stableId }) => stableId));
	return [
		...numberList
			.filter((number) => !cardByNumber[number] || !(stableIdListByNumber[number] || []).length)
			.map((number) => `number ${number} lacks its card or its stableIds`),
		...findRepeated(placedList).map((stableId) => `${stableId} is under two numbers`),
		...[...asked].filter((stableId) => !placed.has(stableId)).map((stableId) => `${stableId} is under no number`),
		...[...placed].filter((stableId) => !asked.has(stableId)).map((stableId) => `${stableId} was not a candidate`),
	];
};

module.exports = { writeQuestion };
