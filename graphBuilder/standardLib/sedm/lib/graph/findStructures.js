'use strict';

// Finds the items of the structures file: findStructures({ structures, structuresProfile }) gives
// { itemList, faultList }. The compliance categories, the IDEA indicators and the use cases are such
// items. structuresProfile.json says where each kind is and what its fields are.
//
// An item can have parts, as an IEP component has subcomponents. A part is an item too, and refers
// to the one it is part of.

const stableIds = require('./stableIds');

// The graph would give a list of one thing back as that thing alone, so lists are carried as text.
const carryValue = (fieldValue) => (typeof fieldValue === 'object' ? JSON.stringify(fieldValue) : fieldValue);

const followPath = ({ structures, pathList }) => pathList.reduce((found, fieldName) => found?.[fieldName], structures);

const findStructures = ({ structures, structuresProfile }) => {
	const { sectionList, optionSetSectionName, omittedPathList } = structuresProfile;
	const faultList = [];

	const noteUnknownFields = ({ found, knownNameList, place }) =>
		Object.keys(found)
			.filter((fieldName) => !knownNameList.includes(fieldName))
			.forEach((fieldName) => faultList.push(`${place}: structuresProfile.json doesn't say what ${fieldName} is`));

	// --------------------------------------------------
	// ONE ITEM

	const describeItem = ({ item, section, supportKind, parentIdentityList = [], owningName, place }) => {
		const { perStandardLabel, identityFieldName, nameFieldName, descriptionFieldName } = section;
		const { propertyNameByFieldName, referenceList = [], partSection } = section;

		noteUnknownFields({
			found: item,
			knownNameList: [
				identityFieldName,
				nameFieldName,
				descriptionFieldName,
				...Object.keys(propertyNameByFieldName),
				...referenceList.map(({ fieldName }) => fieldName),
				partSection?.listFieldName,
			],
			place,
		});

		const identityList = [...parentIdentityList, item[identityFieldName]];
		return {
			stableId: stableIds.forSupport({ supportKind, identityList }),
			perStandardLabel,
			name: item[nameFieldName],
			description: item[descriptionFieldName],
			path: [supportKind, ...identityList].join('.'),
			owningName,
			carriedProperties: Object.fromEntries(
				Object.entries(propertyNameByFieldName)
					.filter(([fieldName]) => item[fieldName] !== undefined)
					.map(([fieldName, propertyName]) => [propertyName, carryValue(item[fieldName])]),
			),
			referenceList: referenceList
				.filter(({ fieldName }) => item[fieldName] !== undefined)
				.map(({ fieldName, targetKind, locator }) => ({
					locator,
					toStableId: stableIds.forSupport({ supportKind: targetKind, identityList: [item[fieldName]] }),
				})),
			place,
		};
	};

	// --------------------------------------------------
	// AN ITEM WITH ITS PARTS

	const describeWithParts = ({ item, section, place }) => {
		const { supportKind, partSection } = section;
		const whole = describeItem({ item, section, supportKind, place });
		const partList = (item[partSection?.listFieldName] || []).map((part, index) => ({
			...describeItem({
				// Some parts are only a name.
				item: typeof part === 'string' ? { [partSection.nameFieldName]: part } : part,
				section: partSection,
				supportKind,
				parentIdentityList: [item[section.identityFieldName]],
				owningName: whole.name,
				place: `${place}.${partSection.listFieldName}[${index}]`,
			}),
			referenceList: [{ locator: partSection.locator, toStableId: whole.stableId }],
		}));
		return [whole, ...partList];
	};

	// --------------------------------------------------
	// THE FILE

	const knownPathList = [...sectionList.map(({ sectionPath }) => sectionPath), ...omittedPathList, [optionSetSectionName]];
	noteUnknownFields({ found: structures, knownNameList: knownPathList.map(([sectionName]) => sectionName), place: 'the structures' });

	sectionList
		.filter(({ sectionPath }) => sectionPath.length > 1)
		.forEach(({ sectionPath: [groupName] }) =>
			noteUnknownFields({
				found: structures[groupName],
				knownNameList: knownPathList.filter(([sectionName]) => sectionName === groupName).map(([, fieldName]) => fieldName),
				place: groupName,
			}),
		);

	const itemList = sectionList.flatMap((section) =>
		followPath({ structures, pathList: section.sectionPath }).flatMap((item, index) =>
			describeWithParts({ item, section, place: `${section.sectionPath.join('.')}[${index}]` }),
		),
	);

	return { itemList, faultList };
};

module.exports = { findStructures };
