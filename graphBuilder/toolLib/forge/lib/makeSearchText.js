'use strict';

const { partListByRole } = require('./searchTextParts.json');

const cleanPart = (part) => (part === undefined || part === null ? '' : `${part}`.trim());

const usualElement = ({ role, name, owningName, standardSource }) => {
	const owner = owningName || standardSource;
	return role === 'DmeOptionValue'
		? { name, owningClassName: standardSource, owningName: owner, optionSetName: owner }
		: { name, standardName: standardSource, owningName: owner, owningClassName: owner };
};

// The text a node is found by. Empty when the role has no rule or nothing is left to say; the caller refuses that.
const makeSearchText = ({ role, name, owningName, standardSource, searchTextElement }) => {
	const element = searchTextElement || usualElement({ role, name, owningName, standardSource });
	return (partListByRole[role] || [])
		.map((fieldNameList) => fieldNameList.map((fieldName) => cleanPart(element[fieldName])).find((part) => part !== '') || '')
		.filter((part) => part !== '')
		.join(' | ');
};

module.exports = { makeSearchText };
