'use strict';

// The sheet again, from the entities, the elements and their options.

const { entityParts, elementParts, optionSetParts } = require('./statementParts');

const readElementNodes = ({ graph, sourceProfile, say }) => {
	const { columnList, usedTemplateMark } = sourceProfile;
	const { read, ownerOf, isRoot, ownedNodesOf, sayUnread } = graph;

	const columnsOf = (...carriageList) => columnList.filter(({ carriage }) => carriageList.includes(carriage));
	const [{ propertyName: categoryName }] = columnsOf('identityCategory');
	const textNameList = [...columnsOf('text', 'membership', 'identityCategory').map(({ propertyName }) => propertyName), 'description'];
	const listNameList = columnsOf('textList').map(({ propertyName }) => propertyName);

	const prefixOf = (element) =>
		elementParts({
			entityName: read(ownerOf(element), 'name'),
			category: read(element, categoryName),
			elementName: read(element, 'name'),
		});

	// --------------------------------------------------
	// ENTITIES AND ELEMENTS

	ownedNodesOf('DmeClass').forEach((entity) => say([...entityParts({ entityName: read(entity, 'name') }), 'declared']));

	ownedNodesOf('DmeProperty').forEach((element) => {
		const prefix = prefixOf(element);
		say([...prefix, 'declared']);
		textNameList
			.map((propertyName) => [propertyName, read(element, propertyName)])
			.filter(([, text]) => text !== undefined)
			.forEach(([propertyName, text]) => say([...prefix, propertyName, text]));
		listNameList.forEach((propertyName) =>
			JSON.parse(read(element, propertyName) || '[]').forEach((text) => say([...prefix, propertyName, text])),
		);
	});

	const readTemplateReference = ({ from, to }) =>
		say([...prefixOf(from), 'etlTemplate', read(to, 'csvColumnName'), usedTemplateMark]);

	// --------------------------------------------------
	// OPTIONS

	const filledOptionSets = new Set(ownedNodesOf('DmeOptionValue').map(ownerOf));

	ownedNodesOf('DmeOptionSet').forEach((optionSet) => {
		const owner = ownerOf(optionSet);
		const optionSetName = read(optionSet, 'name');
		if (isRoot(owner)) {
			say([...optionSetParts({ optionSetName }), 'declared']);
			return;
		}
		// The sheet names no option sets, so this one can only have its element's name, and is there for its options.
		if (optionSetName !== read(owner, 'name') || !filledOptionSets.has(optionSet)) {
			sayUnread(optionSet.stableId, 'name', optionSetName);
		}
	});

	ownedNodesOf('DmeOptionValue').forEach((option) => {
		const optionSet = ownerOf(option);
		const owner = ownerOf(optionSet);
		const [name, code] = ['name', 'code'].map((propertyName) => read(option, propertyName));
		if (!owner) {
			sayUnread(option.stableId);
			return;
		}
		if (!isRoot(owner)) {
			say([...prefixOf(owner), 'option', code, name]);
			return;
		}
		const prefix = [...optionSetParts({ optionSetName: read(optionSet, 'name') }), name];
		say([...prefix, 'declared']);
		Object.entries({ code, description: read(option, 'description') })
			.filter(([, text]) => text !== undefined)
			.forEach(([fieldName, text]) => say([...prefix, fieldName, text]));
	});

	return { readTemplateReference };
};

module.exports = { readElementNodes };
