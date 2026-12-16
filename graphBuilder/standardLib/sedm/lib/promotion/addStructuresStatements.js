'use strict';

// What the structures file says: every item, its parts, and the option sets that no element has.

const { itemParts, optionSetParts, asText } = require('./statementParts');
const omittedKinds = require('./omittedKinds.json');

const followPath = ({ structures, pathList }) => pathList.reduce((found, fieldName) => found?.[fieldName], structures);

const addStructuresStatements = ({ structures, structuresProfile, optionLinesByElementName, elementNames, say }) => {
	const { sectionList, optionSetSectionName, omittedPathList } = structuresProfile;

	// --------------------------------------------------
	// ITEMS

	const addItem = ({ item, section, supportKind, parentIdentityList = [] }) => {
		const { identityFieldName, referenceList = [], partSection } = section;
		const identityList = [...parentIdentityList, item[identityFieldName]];
		const prefix = itemParts({ supportKind, identityList });
		say([...prefix, 'declared']);

		Object.entries(item)
			.filter(([fieldName]) => fieldName !== partSection?.listFieldName)
			.forEach(([fieldName, value]) => {
				const reference = referenceList.find((row) => row.fieldName === fieldName);
				say([...prefix, ...(reference ? ['reference', reference.locator, reference.targetKind] : [fieldName]), asText(value)]);
			});

		(item[partSection?.listFieldName] || []).forEach((part) => {
			const partItem = typeof part === 'string' ? { [partSection.nameFieldName]: part } : part;
			const partPrefix = addItem({ item: partItem, section: partSection, supportKind, parentIdentityList: identityList });
			say([...partPrefix, 'partOf', partSection.locator, identityList.join('/')]);
		});
		return prefix;
	};

	sectionList.forEach((section) =>
		followPath({ structures, pathList: section.sectionPath }).forEach((item) =>
			addItem({ item, section, supportKind: section.supportKind }),
		),
	);

	// --------------------------------------------------
	// OPTION SETS

	const isInSheet = ({ cedsElementName, values }) => {
		const declaredText = values.map(({ code, name }) => `${code} - ${name}`).join('\n');
		const sheetList = optionLinesByElementName.get(cedsElementName) || [];
		return sheetList.length > 0 && sheetList.every((lineList) => lineList.join('\n') === declaredText);
	};

	Object.entries(structures[optionSetSectionName]).forEach(([optionSetName, optionSet]) => {
		const prefix = optionSetParts({ optionSetName });
		if (optionSet.cedsElementName) {
			say([...prefix, asText(optionSet)], isInSheet(optionSet) ? { omittedKind: 'restatedOptionSet' } : {});
			return;
		}
		say([...prefix, 'declared']);
		optionSet.values.forEach(({ name, ...others }) => {
			say([...prefix, name, 'declared']);
			Object.entries(others).forEach(([fieldName, value]) => say([...prefix, name, fieldName, asText(value)]));
		});
	});

	// --------------------------------------------------
	// WHAT IS LEFT OUT

	omittedPathList.forEach((pathList) => {
		const placeText = pathList.join('.');
		const omittedKind = omittedKinds.byStructuresPath[placeText];
		const content = followPath({ structures, pathList });
		if (omittedKind !== 'restatedElement') {
			say(['structures', placeText, asText(content)], { omittedKind });
			return;
		}
		content.forEach((element) =>
			say(['structures', placeText, asText(element)], elementNames.has(element.name) ? { omittedKind } : {}),
		);
	});
};

module.exports = { addStructuresStatements };
