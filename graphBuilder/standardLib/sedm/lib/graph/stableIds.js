'use strict';

const encodeForId = require('../../../../pluginLib/names/encodeForId');

// The permanent IDs of SEDM. They are made of names, and a name may hold any character. What an ID
// may not hold is percent-encoded. The node's name stays as it is.

const forEntity = ({ entityName }) => `sedm:entity/${encodeForId(entityName)}`;

// One entity can have an element of the same name in two categories.
const forElement = ({ entityName, category, elementName }) => {
	const categoryPart = category ? `/category/${encodeForId(category)}` : '';
	return `${forEntity({ entityName })}${categoryPart}/element/${encodeForId(elementName)}`;
};

const forOptionSetOfElement = ({ elementStableId }) => `${elementStableId}/optionSet`;
const forDeclaredOptionSet = ({ optionSetName }) => `sedm:declaredOptionSet/${encodeForId(optionSetName)}`;
const forOption = ({ optionSetStableId, optionName }) => `${optionSetStableId}/${encodeForId(optionName)}`;

// An identity may be a number.
const forSupport = ({ supportKind, identityList }) =>
	[`sedm:${supportKind}`, ...identityList.map((identity) => encodeForId(String(identity)))].join('/');

module.exports = { forEntity, forElement, forOptionSetOfElement, forDeclaredOptionSet, forOption, forSupport };
