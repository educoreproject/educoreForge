'use strict';

// Each text in the base block that has a replacement character, U+FFFD, where the publisher's file lost
// a letter: [{ node, propertyName, valueOrdinal, text }]. Copies of other texts aren't looked at.

const { notOwnTextLabelList, notOwnTextRoleList, copiedPropertyNameList } = require('../repairRules.json');

const lostCharacter = '�';

const listValues = (value) => (Array.isArray(value) ? value : [value]);

const hasOwnTexts = ({ labels, role }) =>
	!notOwnTextRoleList.includes(role) && !labels.some((label) => notOwnTextLabelList.includes(label));

const findInNode = (node) =>
	Object.keys(node.propertyByName)
		.filter((propertyName) => !copiedPropertyNameList.includes(propertyName))
		.sort()
		.flatMap((propertyName) =>
			listValues(node.propertyByName[propertyName])
				.map((text, valueOrdinal) => ({ node, propertyName, valueOrdinal, text }))
				.filter(({ text }) => typeof text === 'string' && text.includes(lostCharacter)),
		);

const findDamagedTexts = ({ baseIndex }) =>
	[...baseIndex.nodeByStableId.values()]
		.filter(hasOwnTexts)
		.sort((one, other) => (one.stableId < other.stableId ? -1 : 1))
		.flatMap(findInNode);

module.exports = { findDamagedTexts, listValues, lostCharacter };
