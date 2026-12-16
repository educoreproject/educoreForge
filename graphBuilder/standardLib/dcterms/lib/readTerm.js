'use strict';

// What the statements about one term say, sorted by the profile's reading of each predicate:
//
//     { role, perStandardLabel, propertyByName, linkList: [{ edgeType, toIri, edgeProperties }], faultList }
//
// A link to a term of this vocabulary becomes an edge. A link to anything else is kept as text in crossRefs.

const rdfTypeIri = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

const makeReadTerm = ({ termProfile }) => {
	const { namespaceIri, nodeKindByTypeIri, carriedTypeIriList, valueKindByName, readingByPredicateIri, knownMistakeList } = termProfile;

	const isOurTerm = ({ termKind, iri }) => termKind === 'iri' && iri.startsWith(namespaceIri);
	const addressOf = ({ subjectIri, predicateIri, objectIri }) => [subjectIri, predicateIri, objectIri].join(' ');
	const mistakeIdByAddress = new Map(knownMistakeList.map((mistake) => [addressOf(mistake), mistake.mistakeId]));

	// --------------------------------------------------
	// THE TYPES, ONE OF WHICH DECIDES THE KIND OF NODE

	const readTypes = ({ typeIriList }) => {
		const decidingList = typeIriList.filter((typeIri) => nodeKindByTypeIri[typeIri]);
		const unknownList = typeIriList.filter((typeIri) => !nodeKindByTypeIri[typeIri] && !carriedTypeIriList.includes(typeIri));
		return {
			nodeKind: nodeKindByTypeIri[decidingList[0]],
			typeFaultList: [
				...unknownList.map((typeIri) => `the type ${typeIri} isn't in the profile`),
				...(decidingList.length === 1 ? [] : [`${decidingList.length} of its types decide the kind of node, not one`]),
			],
		};
	};

	// --------------------------------------------------
	// ONE STATEMENT: a property, a link, a cross reference, a known mistake or a fault

	const readStatement = ({ subjectIri, predicateIri, objectTerm, lineNumber }) => {
		const reading = readingByPredicateIri[predicateIri];
		const where = `line ${lineNumber}: ${predicateIri}`;
		if (!reading) {
			return { fault: `${where} isn't in the profile` };
		}
		if (reading.carriedName) {
			const expected = valueKindByName[reading.valueKind];
			const isExpected = Object.keys(expected).every((fieldName) => objectTerm[fieldName] === expected[fieldName]);
			return isExpected
				? { property: [reading.carriedName, objectTerm.termKind === 'iri' ? objectTerm.iri : objectTerm.lexicalForm] }
				: { fault: `${where} has another kind of value than ${reading.valueKind}` };
		}
		if (objectTerm.termKind !== 'iri') {
			return { fault: `${where} has a value that isn't an IRI` };
		}
		if (!isOurTerm(objectTerm)) {
			return { crossReference: { raw: objectTerm.iri, locator: predicateIri } };
		}
		const mistakeId = mistakeIdByAddress.get(addressOf({ subjectIri, predicateIri, objectIri: objectTerm.iri }));
		if (mistakeId) {
			return { mistakeId };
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

	// --------------------------------------------------
	// THE TERM

	const readTerm = ({ subjectIri, statementList }) => {
		const isType = ({ predicateIri }) => predicateIri === rdfTypeIri;
		const typeIriList = statementList.filter(isType).map(({ objectTerm }) => objectTerm.iri).sort();
		const { nodeKind, typeFaultList } = readTypes({ typeIriList });

		const foundList = statementList
			.filter((statement) => !isType(statement))
			.map((statement) => readStatement({ ...statement, subjectIri }));
		const pick = (fieldName) => foundList.map((found) => found[fieldName]).filter((value) => value);

		const propertyList = pick('property');
		const nameList = propertyList.map(([propertyName]) => propertyName);
		const repeatedList = nameList.filter((propertyName, index) => nameList.indexOf(propertyName) !== index);
		const placeOf = ({ raw, locator }) => `${locator} ${raw}`;
		const crossReferenceList = pick('crossReference').sort((one, other) => (placeOf(one) < placeOf(other) ? -1 : 1));
		const mistakeIdList = pick('mistakeId').sort();

		return {
			...nodeKind,
			propertyByName: {
				...Object.fromEntries(propertyList),
				rdfTypeList: JSON.stringify(typeIriList),
				...(crossReferenceList.length > 0 && { crossRefs: JSON.stringify(crossReferenceList) }),
				...(mistakeIdList.length > 0 && { sourceErratum: mistakeIdList.join(',') }),
			},
			linkList: pick('link'),
			mistakeIdList,
			faultList: [
				...typeFaultList,
				...pick('fault'),
				...repeatedList.map((propertyName) => `it has ${propertyName} twice`),
			].map((fault) => `${subjectIri}: ${fault}`),
		};
	};

	return { readTerm };
};

module.exports = makeReadTerm;
