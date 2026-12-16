'use strict';

// What the statements about one subject say:
//
//     { nodeKind, isHeader, propertyByName, linkList: [{ edgeType, toIri, edgeProperties }], schemeIriList, faultList }
//
// The profile reads each predicate as a text, a link, a list, or whichever of them the value is.
// A link to a subject of the files becomes an edge. A link to anything else is kept as text in crossRefs.

const rdfIris = require('./rdfIris.json');

const readingNameByTermKind = { literal: 'text', iri: 'link', blankNode: 'list' };

const makeReadSubject = ({ sourceProfile, namedByIri }) => {
	const { headerTypeIri, borrowedNodeKind, nodeKindByTypeIri, nodeKindByPredicateIri, carriedTypeIriList, readingByPredicateIri } =
		sourceProfile;

	// --------------------------------------------------
	// THE KIND OF NODE

	const readNodeKind = ({ isOwn, typeIriList, predicateIriList }) => {
		const unknownList = typeIriList.filter((typeIri) => !nodeKindByTypeIri[typeIri] && !carriedTypeIriList.includes(typeIri));
		const isHeader = typeIriList.includes(headerTypeIri);
		if (!isOwn && !isHeader) {
			return { nodeKind: borrowedNodeKind, unknownList, decidingCount: 1 };
		}
		const decidingList = [
			...typeIriList.map((typeIri) => nodeKindByTypeIri[typeIri]),
			...(typeIriList.length === 0 ? predicateIriList.map((predicateIri) => nodeKindByPredicateIri[predicateIri]) : []),
		].filter((nodeKind) => nodeKind);
		return { nodeKind: decidingList[0] || {}, unknownList, decidingCount: decidingList.length };
	};

	// --------------------------------------------------
	// ONE STATEMENT

	const readText = ({ reading, objectTerm, where }) => {
		const { carriedName, datatypeIri, languageTag, isInteger } = reading;
		const isExpected =
			objectTerm.datatypeIri === datatypeIri &&
			objectTerm.languageTag === languageTag &&
			(!isInteger || /^\d+$/.test(objectTerm.lexicalForm));
		return isExpected
			? { property: [carriedName, isInteger ? Number(objectTerm.lexicalForm) : objectTerm.lexicalForm] }
			: { fault: `${where} has another datatype or language than the profile says` };
	};

	const readLink = ({ reading, objectTerm, predicateIri, where }) => {
		const isSubject = Boolean(namedByIri[objectTerm.iri]);
		if (!isSubject) {
			return reading.mayBeOutside
				? { crossReference: { raw: objectTerm.iri, locator: predicateIri } }
				: { fault: `${where} links to ${objectTerm.iri}, which the files don't describe` };
		}
		if (!reading.edgeType) {
			return { fault: `${where} links to ${objectTerm.iri}, and the profile has no edge type for it` };
		}
		return {
			link: {
				edgeType: reading.edgeType,
				toIri: objectTerm.iri,
				...(reading.hasLocator && { edgeProperties: { locator: predicateIri } }),
			},
		};
	};

	const readList = ({ reading, objectTerm, itemIriListByLabel, where }) => {
		const itemIriList = itemIriListByLabel[objectTerm.blankNodeLabel];
		return itemIriList
			? { property: [reading.carriedName, JSON.stringify(itemIriList)] }
			: { fault: `${where} has a blank node that isn't the start of a list` };
	};

	const readByTermKind = { literal: readText, iri: readLink, blankNode: readList };

	const readStatement = ({ predicateIri, objectTerm, lineNumber, itemIriListByLabel }) => {
		const where = `line ${lineNumber}: ${predicateIri}`;
		const readingName = readingNameByTermKind[objectTerm.termKind];
		const reading = readingByPredicateIri[predicateIri]?.[readingName];
		return reading
			? readByTermKind[objectTerm.termKind]({ reading, objectTerm, predicateIri, itemIriListByLabel, where })
			: { fault: `${where} with a ${readingName} isn't in the profile` };
	};

	// --------------------------------------------------
	// SEVERAL VALUES OF ONE PROPERTY

	const manyNameList = Object.values(readingByPredicateIri).flatMap(({ text }) => (text?.isMany ? text.carriedName : []));

	const joinValues = (propertyList) => {
		const valueListByName = Object.groupBy(propertyList, ([carriedName]) => carriedName);
		const entryList = Object.entries(valueListByName).map(([carriedName, pairList]) => [carriedName, pairList.map(([, value]) => value)]);
		return {
			propertyByName: Object.fromEntries(
				entryList.map(([carriedName, valueList]) => [
					carriedName,
					manyNameList.includes(carriedName) ? JSON.stringify(valueList.sort()) : valueList[0],
				]),
			),
			repeatedList: entryList
				.filter(([carriedName, valueList]) => valueList.length > 1 && !manyNameList.includes(carriedName))
				.map(([carriedName]) => carriedName),
		};
	};

	// --------------------------------------------------
	// THE SUBJECT

	const readSubject = ({ subjectIri, statementList, itemIriListByLabel }) => {
		const pickObjects = (wantedIri) =>
			statementList.filter(({ predicateIri }) => predicateIri === wantedIri).map(({ objectTerm }) => objectTerm.iri);
		const typeIriList = pickObjects(rdfIris.type).sort();
		const { nodeKind, unknownList, decidingCount } = readNodeKind({
			isOwn: namedByIri[subjectIri].isOwn,
			typeIriList,
			predicateIriList: statementList.map(({ predicateIri }) => predicateIri),
		});

		const foundList = statementList
			.filter(({ predicateIri }) => ![rdfIris.type, rdfIris.inScheme].includes(predicateIri))
			.map((statement) => readStatement({ ...statement, itemIriListByLabel }));
		const pick = (fieldName) => foundList.map((found) => found[fieldName]).filter((value) => value);
		const { propertyByName, repeatedList } = joinValues(pick('property'));
		const placeOf = ({ raw, locator }) => `${locator} ${raw}`;
		const crossReferenceList = pick('crossReference').sort((one, other) => (placeOf(one) < placeOf(other) ? -1 : 1));

		return {
			nodeKind,
			isHeader: typeIriList.includes(headerTypeIri),
			propertyByName: {
				rdfTypeList: JSON.stringify(typeIriList),
				...propertyByName,
				...(crossReferenceList.length > 0 && { crossRefs: JSON.stringify(crossReferenceList) }),
			},
			linkList: pick('link'),
			schemeIriList: pickObjects(rdfIris.inScheme),
			faultList: [
				...unknownList.map((typeIri) => `the type ${typeIri} isn't in the profile`),
				...(decidingCount === 1 ? [] : [`${decidingCount} of its statements decide the kind of node, not one`]),
				...pick('fault'),
				...repeatedList.map((carriedName) => `it has ${carriedName} twice`),
			].map((fault) => `${subjectIri}: ${fault}`),
		};
	};

	return { readSubject };
};

module.exports = makeReadSubject;
