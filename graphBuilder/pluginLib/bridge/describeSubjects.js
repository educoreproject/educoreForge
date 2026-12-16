'use strict';

// What a judge may see of each source element: the pairing's shown fields, and what its owner is.
//
// computeFieldByName holds the few fields that aren't a property of the element, each a function of
// { node, contextName }.

const readShownValue = ({ node, fieldName, contextName, computeFieldByName }) => {
	if (computeFieldByName[fieldName]) {
		return computeFieldByName[fieldName]({ node, contextName });
	}
	const value = node.propertyByName[fieldName];
	return fieldName === 'name' && value === undefined ? node.stableId : value;
};

const readOwningDefinition = ({ node, block }) => {
	const owner = block.nodeByStableId.get(node.propertyByName.parentId);
	const definition = owner && owner.propertyByName.description;
	return (definition && definition.trim()) || null;
};

const describeSubjects = ({ elementList, block, shownFieldNameList, computeFieldByName }) => {
	const descriptionList = elementList.map(({ stableId, contextName }) => {
		const node = block.nodeByStableId.get(stableId);
		const fieldList = shownFieldNameList
			.map((fieldName) => ({
				fieldName,
				value: readShownValue({ node, fieldName, contextName, computeFieldByName }),
			}))
			.filter(({ value }) => value !== undefined && value !== null);

		return { stableId, fieldList, owningDefinition: readOwningDefinition({ node, block }) };
	});

	return { descriptionList };
};

module.exports = describeSubjects;
