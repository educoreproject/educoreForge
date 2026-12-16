'use strict';

// Finds the objects that RefId fields refer to: findReferences({ fieldList, tableTitleByRefIdName })
// gives { referenceList, unresolvedXpathList, faultList }.
//
// StudentPersonalRefId refers to StudentPersonal. The names that don't say it so plainly are in the
// map, which names the object by the title of its table. Nothing is guessed: a field that neither
// way leads to an object has no reference, and is reported.

// The map says this of a field that may refer to any object.
const anyObjectTitle = 'UNRESOLVABLE_GENERIC_REF';

// An object's own @RefId is its identity, not a reference.
const refIdNamePattern = /^@?([^@].*)RefId$/;

const findReferences = ({ fieldList, tableTitleByRefIdName }) => {
	const objectPathByTableTitle = new Map(fieldList.map(({ tableTitle, objectPath }) => [tableTitle, objectPath]));
	const objectPathByName = new Map(fieldList.map(({ objectName, objectPath }) => [objectName, objectPath]));

	const faultList = Object.entries(tableTitleByRefIdName)
		.filter(([, tableTitle]) => tableTitle !== anyObjectTitle && !objectPathByTableTitle.has(tableTitle))
		.map(([refIdName, tableTitle]) => `the RefId map has ${refIdName} refer to the table ${tableTitle}, which isn't in the source`);

	const foundList = fieldList
		.filter(({ name }) => refIdNamePattern.test(name))
		.map(({ name, xpath }) => {
			const [, baseName] = name.match(refIdNamePattern);
			const tableTitle = tableTitleByRefIdName[`${baseName}RefId`];
			return tableTitle
				? { xpath, objectPath: objectPathByTableTitle.get(tableTitle), resolvedThrough: 'refIdResolutionMap' }
				: { xpath, objectPath: objectPathByName.get(baseName), resolvedThrough: 'objectName' };
		});

	return {
		referenceList: foundList.filter(({ objectPath }) => objectPath),
		unresolvedXpathList: foundList.filter(({ objectPath }) => !objectPath).map(({ xpath }) => xpath),
		faultList,
	};
};

module.exports = { findReferences };
