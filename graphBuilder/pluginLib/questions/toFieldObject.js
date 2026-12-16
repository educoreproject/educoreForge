'use strict';

// [{ fieldName, value }] as an object of values by name.

const toFieldObject = (fieldList) =>
	Object.fromEntries(fieldList.map(({ fieldName, value }) => [fieldName, value]));

module.exports = toFieldObject;
