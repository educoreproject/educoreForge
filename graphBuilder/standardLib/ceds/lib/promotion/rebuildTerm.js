'use strict';

const {
	datatypeNamespace,
	aboutAttributeName,
	resourceAttributeName,
	ruleByStatementName,
	historyEntryElementName,
	historyFieldNameList,
	restrictionElementName,
	restrictionFieldByStatementName,
} = require('../ontologyRules.json');
const { elementNameByRole, datatypeByStatementName, derivedPropertyNameListByRole } = require('./rebuildRules.json');

const { everyRole: alwaysDerivedNameList, ...derivedNameListByRole } = derivedPropertyNameListByRole;
const asList = (found) => (found === undefined ? [] : [found].flat());

// --------------------------------------------------
// ELEMENTS, in the shape that readXml gives

const makeElement = ({ tag, attributes = {}, children = [], text = '' }) => ({ tag, attributes, children, text });
const makeReference = ({ tag, iri }) => makeElement({ tag, attributes: { [resourceAttributeName]: iri } });
const makeTextElement = ({ tag, text }) =>
	makeElement({
		tag,
		attributes: datatypeByStatementName[tag] ? { 'rdf:datatype': datatypeByStatementName[tag] } : {},
		text: String(text),
	});

// --------------------------------------------------
// THE PROPERTIES OF A NODE: each gives the elements it was made from

const statementNameByProperty = Object.fromEntries(
	Object.entries(ruleByStatementName)
		.filter(([, { propertyName }]) => propertyName)
		.map(([statementName, { propertyName }]) => [propertyName, statementName])
);

const readCarried = ({ propertyName, propertyValue }) => {
	const tag = statementNameByProperty[propertyName];
	return asList(propertyValue).map((found) =>
		ruleByStatementName[tag].valueKind === 'iri' ? makeReference({ tag, iri: found }) : makeTextElement({ tag, text: found })
	);
};

const referencesAs =
	(tag) =>
	({ propertyValue }) =>
		asList(propertyValue).map((iri) => makeReference({ tag, iri }));

const textsAs =
	(tag) =>
	({ propertyValue }) =>
		asList(propertyValue).map((text) => makeTextElement({ tag, text }));

const entityReaderByProperty = {
	name: textsAs('rdfs:label'),
	description: textsAs('dc:description'),
	declaredTypes: referencesAs('rdf:type'),
	crossRefs: ({ propertyValue }) => JSON.parse(propertyValue).map(({ raw }) => makeTextElement({ tag: 'dc:identifier', text: raw })),
	dataType: ({ propertyValue }) => [makeReference({ tag: 'schema:rangeIncludes', iri: `${datatypeNamespace}${propertyValue}` })],
	foreignRangeRefs: referencesAs('schema:rangeIncludes'),
	allDomainIds: ({ propertyValue, classIriByCedsId }) =>
		asList(propertyValue).map((cedsId) => makeReference({ tag: 'schema:domainIncludes', iri: classIriByCedsId.get(cedsId) || cedsId })),
};
const wordReaderByProperty = {
	name: entityReaderByProperty.name,
	description: entityReaderByProperty.description,
	allDomainIds: referencesAs('schema:domainIncludes'),
	vocabularyRangeRefs: referencesAs('schema:rangeIncludes'),
};

const historyReaderByProperty = Object.fromEntries(historyFieldNameList.map((fieldName) => [fieldName, textsAs(fieldName)]));
const restrictionReaderByProperty = Object.fromEntries(
	Object.entries(restrictionFieldByStatementName).map(([statementName, fieldName]) => [fieldName, referencesAs(statementName)])
);

const ownReadersByRole = { DmeEditHistoryEntry: historyReaderByProperty, DmeRestriction: restrictionReaderByProperty };

const findReader = ({ role, propertyName }) => {
	if (ownReadersByRole[role]) {
		return ownReadersByRole[role][propertyName];
	}
	const readerByProperty = role === 'DmeVocabularyTerm' ? wordReaderByProperty : entityReaderByProperty;
	return readerByProperty[propertyName] || (statementNameByProperty[propertyName] && readCarried);
};

// What no rule reads is given back by its name.
const readNode = ({ node, classIriByCedsId }) => {
	const { stableId, role, propertyByName } = node;
	const ignoredNameList = [...alwaysDerivedNameList, ...derivedNameListByRole[role]];
	const readList = Object.entries(propertyByName)
		.filter(([propertyName]) => !ignoredNameList.includes(propertyName))
		.map(([propertyName, propertyValue]) => {
			const readProperty = findReader({ role, propertyName });
			return readProperty
				? { children: readProperty({ propertyName, propertyValue, classIriByCedsId }), unreadList: [] }
				: { children: [], unreadList: [[stableId, propertyName, JSON.stringify(propertyValue)]] };
		});
	return { children: readList.flatMap(({ children }) => children), unreadList: readList.flatMap(({ unreadList }) => unreadList) };
};

// --------------------------------------------------
// THE RECORDS OF A TERM

const bySequence = (a, b) => a.propertyByName.sequence - b.propertyByName.sequence;

const wrapRecords = {
	DmeEditHistoryEntry: (recordChildrenList) => [
		makeElement({
			tag: 'editHistory',
			attributes: { 'rdf:parseType': 'Collection' },
			children: recordChildrenList.map((children) => makeElement({ tag: historyEntryElementName, children })),
		}),
	],
	DmeRestriction: (recordChildrenList) =>
		recordChildrenList.map((children) =>
			makeElement({ tag: 'rdfs:subClassOf', children: [makeElement({ tag: restrictionElementName, children })] })
		),
};

const rebuildRecords = ({ recordList, role }) => {
	const readList = recordList.filter((record) => record.role === role).sort(bySequence).map((node) => readNode({ node }));
	return {
		children: readList.length > 0 ? wrapRecords[role](readList.map(({ children }) => children)) : [],
		unreadList: readList.flatMap(({ unreadList }) => unreadList),
	};
};

// The element of one term: what its node says, what its edges say, and its records.
const rebuildTerm = ({ node, statedReferenceList, recordList, classIriByCedsId }) => {
	const { stableId, role, propertyByName } = node;
	const partList = [
		readNode({ node, classIriByCedsId }),
		{ children: statedReferenceList.map(({ statementName, iri }) => makeReference({ tag: statementName, iri })), unreadList: [] },
		...Object.keys(wrapRecords).map((recordRole) => rebuildRecords({ recordList, role: recordRole })),
	];
	return {
		element: makeElement({
			tag: elementNameByRole[role] || propertyByName.sourceElementName,
			attributes: { [aboutAttributeName]: stableId },
			children: partList.flatMap(({ children }) => children),
		}),
		unreadList: partList.flatMap(({ unreadList }) => unreadList),
	};
};

module.exports = { rebuildTerm, makeElement, makeTextElement };
