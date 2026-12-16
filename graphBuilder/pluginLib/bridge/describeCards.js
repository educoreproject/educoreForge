'use strict';

// What a judge may see of each HubReference card: the shown fields, with the target's own prefixes
// taken off, and the ideas in the card's names.
//
// hiddenPrefixList holds the prefixes of the target's IDs, such as 'abc:'. Left in, they would tell
// the judge which card a source element names.

const splitNameIntoIdeas = require('./splitNameIntoIdeas');

const makePrefixRemover = ({ hiddenPrefixList }) => {
	if (hiddenPrefixList.length === 0) {
		return (value) => value;
	}
	const prefixPattern = new RegExp(`(?:${hiddenPrefixList.join('|')})(?=[A-Za-z])`, 'g');
	const removePrefixes = (value) => {
		if (Array.isArray(value)) {
			return value.map(removePrefixes);
		}
		return typeof value === 'string' ? value.replace(prefixPattern, '') : value;
	};
	return removePrefixes;
};

const toList = (value) => (Array.isArray(value) ? value : [value]);

const describeCards = ({ elementList, block, shownFieldNameList, hiddenPrefixList }) => {
	const removePrefixes = makePrefixRemover({ hiddenPrefixList });

	const readShownName = ({ stableId, propertyByName }) => {
		const { name, qualifierNames } = propertyByName;
		const plainName = name === undefined ? stableId : name;
		return removePrefixes(
			qualifierNames === undefined
				? plainName
				: `${plainName} (${toList(qualifierNames).join('; ')})`,
		);
	};

	const descriptionList = elementList.map(({ stableId }) => {
		const node = block.nodeByStableId.get(stableId);
		const shownName = readShownName(node);
		const { ideaList } = splitNameIntoIdeas({
			nameList: [removePrefixes(node.propertyByName.domainName), shownName].filter(Boolean),
		});
		const valueByFieldName = { name: shownName, componentIdeaList: ideaList.join(', ') };

		const fieldList = shownFieldNameList
			.map((fieldName) => ({
				fieldName,
				value: valueByFieldName[fieldName] || removePrefixes(node.propertyByName[fieldName]),
			}))
			.filter(({ value }) => value !== undefined);

		return { stableId, fieldList, owningDefinition: null };
	});

	return { descriptionList };
};

module.exports = describeCards;
