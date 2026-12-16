'use strict';

const { readStatement } = require('./readStatement');
const {
	termNamespace,
	aboutAttributeName,
	optionSetTypeIri,
	entityKindByElementName,
	vocabularyElementNameList,
	idRuleByKind,
	ruleByStatementName,
} = require('./ontologyRules.json');

const oneOrAll = (list) => (list.length === 1 ? list[0] : list);

// --------------------------------------------------
// WHAT THE ELEMENT SAYS: { valuesOf, carriedProperties, faultList }

const readStatements = (element) => {
	const valueListByStatementName = {};
	const faultList = [];
	element.children.forEach((child) => {
		const rule = ruleByStatementName[child.tag];
		if (!rule) {
			faultList.push(`the statement ${child.tag} has no rule`);
			return;
		}
		const read = readStatement({ element: child, valueKind: rule.valueKind });
		faultList.push(...read.faultList);
		valueListByStatementName[child.tag] = [...(valueListByStatementName[child.tag] || []), ...read.valueList];
	});
	const valuesOf = (statementName) => [...new Set(valueListByStatementName[statementName] || [])];

	return {
		valuesOf,
		faultList,
		carriedProperties: Object.fromEntries(
			Object.keys(valueListByStatementName)
				.filter((statementName) => ruleByStatementName[statementName].propertyName && valuesOf(statementName).length > 0)
				.map((statementName) => [ruleByStatementName[statementName].propertyName, oneOrAll(valuesOf(statementName))])
		),
	};
};

// --------------------------------------------------
// ITS KIND AND ITS ID

// CEDS numbers an option set like a class and calls a value NI. The graph's IDs say which is which.
const makeCedsId = ({ kind, identifier }) => {
	const { sourcePrefix, cedsIdPrefix } = idRuleByKind[kind];
	const match = new RegExp(`^${sourcePrefix}(\\d{6,})$`).exec(identifier);
	return match ? `${cedsIdPrefix}${match[1]}` : undefined;
};

const kindOf = ({ element, typeIriList }) => {
	const elementKind = entityKindByElementName[element.tag];
	return elementKind === 'class' && typeIriList.includes(optionSetTypeIri) ? 'optionSet' : elementKind;
};

const findEntityFaults = ({ iri, kind, identifierList, nameList, cedsId }) => [
	...(identifierList.length === 1 ? [] : [`it has ${identifierList.length} identifiers`]),
	...(nameList.length === 1 ? [] : [`it has ${nameList.length} names`]),
	...(kind === undefined || cedsId ? [] : [`${identifierList[0]} is no ID of a ${kind}`]),
	...(iri === `${termNamespace}${identifierList[0]}` ? [] : [`its address doesn't end with its identifier ${identifierList[0]}`]),
];

// A class whose identifier was forgotten would otherwise become a word, and leave the data model unseen.
const isAddressOfEntity = (iri) => {
	const sourcePrefixList = Object.values(idRuleByKind).map(({ sourcePrefix }) => sourcePrefix);
	return new RegExp(`^${termNamespace}(${sourcePrefixList.join('|')})\\d{6,}$`).test(iri);
};

const findWordFaults = ({ iri, nameList }) => [
	...(isAddressOfEntity(iri) ? ['it has no identifier'] : []),
	...(nameList.length > 1 ? [`it has ${nameList.length} names`] : []),
];

const findMisplacedStatements = ({ kind, valuesOf }) =>
	Object.entries(ruleByStatementName)
		// A restriction may stand on any kind. Only an address says what class it is under.
		.filter(([statementName, { kindList }]) => kindList && !kindList.includes(kind) && valuesOf(statementName).some((value) => typeof value === 'string'))
		.map(([statementName]) => `${statementName} means nothing on a ${kind}`);

// --------------------------------------------------
// THE TERM

// A term with a CEDS identifier is an entity: a class, a property, an option set or an option value. One without is a word
// that the ontology is written with, such as rdf:Property or changeVersion: a vocabularyTerm.
const readTerm = (element) => {
	const iri = element.attributes[aboutAttributeName];
	const { valuesOf, carriedProperties, faultList } = readStatements(element);
	const typeIriList = valuesOf('rdf:type');
	const identifierList = valuesOf('dc:identifier');
	const nameList = valuesOf('rdfs:label');
	const isVocabularyTerm = identifierList.length === 0 && vocabularyElementNameList.includes(element.tag);
	const kind = isVocabularyTerm ? 'vocabularyTerm' : kindOf({ element, typeIriList });
	const cedsId = isVocabularyTerm || !kind ? undefined : makeCedsId({ kind, identifier: identifierList[0] });
	const subClassOfList = valuesOf('rdfs:subClassOf');

	return {
		term: {
			iri,
			kind,
			elementName: element.tag,
			identifier: identifierList[0],
			cedsId,
			name: nameList[0],
			description: valuesOf('dc:description').length > 0 ? oneOrAll(valuesOf('dc:description')) : undefined,
			carriedProperties,
			typeIriList,
			parentClassIriList: subClassOfList.filter((parent) => typeof parent === 'string'),
			restrictionList: subClassOfList.filter((parent) => typeof parent !== 'string'),
			domainIriList: valuesOf('schema:domainIncludes'),
			rangeIriList: valuesOf('schema:rangeIncludes'),
			schemeIriList: valuesOf('skos:inScheme'),
			editHistory: valuesOf('editHistory'),
		},
		faultList: [
			...(iri && Object.keys(element.attributes).length === 1 ? [] : [`its attributes are ${Object.keys(element.attributes).join(', ')}`]),
			...(kind ? [] : [`the element ${element.tag} has no rule`]),
			...(isVocabularyTerm ? findWordFaults({ iri, nameList }) : findEntityFaults({ iri, kind, identifierList, nameList, cedsId })),
			...(kind ? findMisplacedStatements({ kind, valuesOf }) : []),
			...faultList,
		].map((fault) => `${iri}: ${fault}`),
	};
};

module.exports = { readTerm };
