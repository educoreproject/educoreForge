'use strict';

// The one place that knows how a property's value looks in a block and how it looks in memory.
// In a block every value is a list. In memory a list of one is its one value, unless the graph
// contract says that the property is always a list.

const { listValuedPropertyNameList } = require('../graph/graphContract.json');

const listValuedPropertyNames = new Set(listValuedPropertyNameList);

const valueInMemory = ({ propertyName, valueList }) =>
	valueList.length === 1 && !listValuedPropertyNames.has(propertyName) ? valueList[0] : valueList;

const valueInBlock = ({ value }) => (Array.isArray(value) ? value : [value]);

const propertiesInMemory = ({ valueListByName }) => {
	const propertyByName = {};
	Object.keys(valueListByName).forEach((propertyName) => {
		propertyByName[propertyName] = valueInMemory({ propertyName, valueList: valueListByName[propertyName] });
	});
	return propertyByName;
};

// A block's names are sorted, so that the same properties always give the same text.
const propertiesInBlock = ({ propertyByName }) => {
	const valueListByName = {};
	Object.keys(propertyByName)
		.sort()
		.forEach((propertyName) => {
			valueListByName[propertyName] = valueInBlock({ value: propertyByName[propertyName] });
		});
	return valueListByName;
};

module.exports = { valueInMemory, valueInBlock, propertiesInMemory, propertiesInBlock };
