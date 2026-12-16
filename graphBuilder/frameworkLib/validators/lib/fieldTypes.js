'use strict';

// The value types a field list may name, and the question each one asks.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

//START OF moduleFunction() ============================================================

const moduleFunction = ({ moduleName } = {}) => {
	const isText = (value) => typeof value === 'string';
	const isNumber = (value) => Number.isFinite(value);
	const isBoolean = (value) => typeof value === 'boolean';
	const isList = (value) => Array.isArray(value);
	const isObject = (value) => value !== null && typeof value === 'object' && !isList(value);
	const orNull = (isRight) => (value) => value === null || isRight(value);

	const isPropertyList = (value) =>
		isList(value) && value.every((member) => isText(member) || isNumber(member) || isBoolean(member));

	// Empty text is settled in checkFields, because the entry may allow it.
	const fieldTypes = {
		string: isText,
		wholeNumber: Number.isInteger,
		number: isNumber,
		boolean: isBoolean,
		null: (value) => value === null,
		object: isObject,
		list: isList,
		stringList: (value) => isList(value) && value.every((member) => isText(member) && member !== ''),
		objectList: (value) => isList(value) && value.every(isObject),
		stringOrNull: orNull(isText),
		numberOrNull: orNull(isNumber),
		objectOrNull: orNull(isObject),
		propertyObject: (value) => isObject(value) && Object.values(value).every(isPropertyList),
		any: () => true,
	};

	return { fieldTypes };
};

//END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
