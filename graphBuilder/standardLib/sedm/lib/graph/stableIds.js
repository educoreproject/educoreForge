'use strict';

// The permanent IDs of SEDM. They are made of names, and a name may hold any character. What an ID
// may not hold is percent-encoded. The node's name stays as it is.

const encodeCharacter = (character) =>
	/[A-Za-z0-9@_$.:-]/.test(character)
		? character
		: encodeURIComponent(character).replace(/[!'()*]/g, (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`);

const encodeName = (name) => Array.from(String(name)).map(encodeCharacter).join('');

const forEntity = ({ entityName }) => `sedm:entity/${encodeName(entityName)}`;

// One entity can have an element of the same name in two categories.
const forElement = ({ entityName, category, elementName }) => {
	const categoryPart = category ? `/category/${encodeName(category)}` : '';
	return `${forEntity({ entityName })}${categoryPart}/element/${encodeName(elementName)}`;
};

const forOptionSetOfElement = ({ elementStableId }) => `${elementStableId}/optionSet`;
const forDeclaredOptionSet = ({ optionSetName }) => `sedm:declaredOptionSet/${encodeName(optionSetName)}`;
const forOption = ({ optionSetStableId, optionName }) => `${optionSetStableId}/${encodeName(optionName)}`;

const forSupport = ({ supportKind, identityList }) => ['sedm:' + supportKind, ...identityList.map(encodeName)].join('/');

module.exports = { forEntity, forElement, forOptionSetOfElement, forDeclaredOptionSet, forOption, forSupport };
