'use strict';

// Fields as lines of text, "name: value", in the order of their names. An empty field has no line.

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

const isEmpty = (value) => value === null || value === undefined || `${value}` === '';

const writeFieldLineList = ({ fieldList, indent }) =>
	[...fieldList]
		.sort((left, right) => compareText(left.fieldName, right.fieldName))
		.filter(({ value }) => !isEmpty(value))
		.map(({ fieldName, value }) => {
			const valueText = typeof value === 'string' ? value : JSON.stringify(value);
			return `${indent}${fieldName}: ${valueText}`;
		});

module.exports = writeFieldLineList;
