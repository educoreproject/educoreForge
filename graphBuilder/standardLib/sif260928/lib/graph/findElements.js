'use strict';

// Finds the elements that have no line of their own in the source: findElements({ fieldList }) gives
// { objectList, containerList }.
//
// SIF's tables list fields. The objects, and the elements between an object and its fields, are only
// in the xpaths. An element between them is here called a container.

const { groupInOrder } = require('./groupInOrder');
const { parentOfXpath } = require('./describePlace');

const findObjects = ({ fieldList }) =>
	groupInOrder({ itemList: fieldList, textOf: ({ objectPath }) => objectPath }).map((ownList) => {
		const [{ objectPath, objectName, tableTitle }] = ownList;
		return { objectPath, objectName, fieldCount: ownList.length, tableTitle };
	});

// An element may have a line too, and attributes below it. Then it is a field, not a container.
const findContainers = ({ fieldList }) => {
	const fieldXpathSet = new Set(fieldList.map(({ xpath }) => xpath));
	const containerByPath = new Map();

	const addWithParents = ({ containerPath, objectPath, objectName }) => {
		if (containerPath === objectPath || containerByPath.has(containerPath)) {
			return;
		}
		addWithParents({ containerPath: parentOfXpath(containerPath), objectPath, objectName });
		if (!fieldXpathSet.has(containerPath)) {
			containerByPath.set(containerPath, { containerPath, name: containerPath.split('/').at(-1), objectName });
		}
	};

	fieldList.forEach(({ xpath, objectPath, objectName }) =>
		addWithParents({ containerPath: parentOfXpath(xpath), objectPath, objectName }),
	);
	return [...containerByPath.values()];
};

const findElements = ({ fieldList }) => ({
	objectList: findObjects({ fieldList }),
	containerList: findContainers({ fieldList }),
});

module.exports = { findElements };
