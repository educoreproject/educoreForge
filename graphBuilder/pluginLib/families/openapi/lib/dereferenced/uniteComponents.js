'use strict';

const { isDeepStrictEqual } = require('util');
const { findShapeFault } = require('../findShapeFault');

// The files together hold one data model: a component that is in several of them must be the same in each.
const uniteComponents = ({ documentList, schemaExclusionList }) => {
	const componentByName = new Map();
	const faultList = [];

	const addComponent = ({ schemaName, shape, sourceFileName }) => {
		const shapeFault = findShapeFault({ shape });
		if (shapeFault) {
			faultList.push(`${schemaName}: in ${sourceFileName}, ${shapeFault}`);
			return;
		}
		const known = componentByName.get(schemaName);
		if (!known) {
			componentByName.set(schemaName, { schemaName, shape, sourceFileNameList: [sourceFileName] });
			return;
		}
		if (!isDeepStrictEqual(known.shape, shape)) {
			faultList.push(`${schemaName}: it is not the same in ${sourceFileName} as in ${known.sourceFileNameList[0]}`);
		}
		known.sourceFileNameList.push(sourceFileName);
	};

	documentList.forEach(({ sourceFileName, document }) => {
		const { schemas } = document.components;
		Object.keys(schemas)
			.filter((schemaName) => !schemaExclusionList.includes(schemaName))
			.forEach((schemaName) => addComponent({ schemaName, shape: schemas[schemaName], sourceFileName }));
	});

	return { componentList: [...componentByName.values()], faultList };
};

module.exports = uniteComponents;
