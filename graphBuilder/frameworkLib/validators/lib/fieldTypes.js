'use strict';

// The value types a field list may name, and the question each one asks.

const isText = (value) => typeof value === 'string';
const isNumber = (value) => Number.isFinite(value);
const isBoolean = (value) => typeof value === 'boolean';
const isList = (value) => Array.isArray(value);
const isObject = (value) => value !== null && typeof value === 'object' && !isList(value);
const isTextWithSomething = (value) => isText(value) && value !== '';
const isPropertyList = (value) =>
	isList(value) && value.every((member) => isText(member) || isNumber(member) || isBoolean(member));

const orNull = (isRight) => (value) => value === null || isRight(value);

// Whether the whole value is of the type. Empty text is settled in checkFields, because the entry
// may allow it.
const fieldTypes = {
	string: isText,
	wholeNumber: Number.isInteger,
	number: isNumber,
	boolean: isBoolean,
	null: (value) => value === null,
	object: isObject,
	list: isList,
	stringList: isList,
	objectList: isList,
	stringOrNull: orNull(isText),
	numberOrNull: orNull(isNumber),
	objectOrNull: orNull(isObject),
	propertyObject: isObject,
	any: () => true,
};

// What every member must be, for the types that say so. A wrong member is then named by its place.
const memberTypes = {
	stringList: { isRightMember: isTextWithSomething, mustBe: 'text that is not empty' },
	objectList: { isRightMember: isObject, mustBe: 'an object' },
	propertyObject: { isRightMember: isPropertyList, mustBe: 'a list of text, numbers or true and false' },
};

module.exports = { fieldTypes, memberTypes };
