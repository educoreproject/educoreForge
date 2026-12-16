'use strict';

const {
	resourceAttributeName,
	attributeNameListByValueKind,
	historyEntryElementName,
	historyFieldNameList,
	restrictionElementName,
	restrictionFieldByStatementName,
} = require('./ontologyRules.json');

const countPattern = /^(0|[1-9][0-9]*)$/;

const readAll = ({ elementList, readOne }) => {
	const readList = elementList.map(readOne);
	return { valueList: readList.flatMap(({ valueList = [] }) => valueList), faultList: readList.flatMap(({ faultList = [] }) => faultList) };
};

const readNamedChildren = ({ element, elementName, readOne }) =>
	readAll({
		elementList: element.children,
		readOne: (child) => (child.tag === elementName ? readOne(child) : { faultList: [`${child.tag} inside ${element.tag} has no rule`] }),
	});

// --------------------------------------------------
// THE KINDS OF VALUE

const readText = ({ tag, text, children }) =>
	children.length > 0 ? { faultList: [`${tag} has elements inside, not a text`] } : { valueList: text === '' ? [] : [text] };

const readCount = (element) =>
	countPattern.test(element.text) ? { valueList: [Number(element.text)] } : { faultList: [`${element.tag} isn't a count: ${JSON.stringify(element.text)}`] };

const readIri = ({ tag, attributes }) =>
	attributes[resourceAttributeName] ? { valueList: [attributes[resourceAttributeName]] } : { faultList: [`${tag} refers to nothing`] };

// Gives each field's one value, by the field's name.
const readFields = ({ element, fieldNameOf, readField }) => {
	const faultList = [];
	const fieldByName = {};
	element.children.forEach((child) => {
		const fieldName = fieldNameOf(child.tag);
		const { valueList = [], faultList: fieldFaultList = [] } = fieldName ? readField(child) : { faultList: [`${child.tag} inside ${element.tag} has no rule`] };
		faultList.push(...fieldFaultList, ...(fieldName in fieldByName ? [`${element.tag} says ${child.tag} twice`] : []));
		valueList.forEach((value) => {
			fieldByName[fieldName] = value;
		});
	});
	return { valueList: [fieldByName], faultList };
};

const readRestriction = (element) =>
	readFields({ element, fieldNameOf: (tag) => restrictionFieldByStatementName[tag], readField: readIri });

const readHistoryEntry = (element) =>
	readFields({ element, fieldNameOf: (tag) => historyFieldNameList.find((fieldName) => fieldName === tag), readField: readText });

const readerByValueKind = {
	text: readText,
	count: readCount,
	iri: readIri,
	// An address stays a text, and a restriction is an object.
	iriOrRestriction: (element) =>
		element.children.length > 0
			? readNamedChildren({ element, elementName: restrictionElementName, readOne: readRestriction })
			: readIri(element),
	history: (element) => readNamedChildren({ element, elementName: historyEntryElementName, readOne: readHistoryEntry }),
};

// Reads one statement about a term: { valueList, faultList }
const readStatement = ({ element, valueKind }) => {
	const unknownAttributeName = Object.keys(element.attributes).find(
		(attributeName) => !attributeNameListByValueKind[valueKind].includes(attributeName)
	);
	const { valueList = [], faultList = [] } = readerByValueKind[valueKind](element);
	return {
		valueList,
		faultList: [...faultList, ...(unknownAttributeName ? [`the attribute ${unknownAttributeName} of ${element.tag} has no rule`] : [])],
	};
};

module.exports = { readStatement };
