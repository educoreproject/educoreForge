'use strict';

// What the graph says, as statements of the kind that the source gives

const rdfTypeIri = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

const readNameList = ['name', 'path', 'parentId', 'rdfTypeList', 'crossRefs', 'sourceErratum'];

const makeReadGraphStatements = ({ collectStatements, sortGraph, writeTerm, termProfile, stableUriPropertyName }) => {
	const { nodeKindByTypeIri, valueKindByName, readingByPredicateIri, knownMistakeList } = termProfile;

	const readingList = Object.entries(readingByPredicateIri).map(([predicateIri, reading]) => ({ ...reading, predicateIri }));
	const carriedReadingList = readingList.filter(({ carriedName }) => carriedName);
	const labelList = Object.values(nodeKindByTypeIri).map(({ perStandardLabel }) => perStandardLabel);

	// an edge with a locator names its predicate; the other edge types have one predicate each
	const findPredicates = ({ edgeType, propertyByName: { locator } }) =>
		readingList
			.filter((reading) => reading.edgeType === edgeType && (reading.hasLocator ? reading.predicateIri === locator : true))
			.map(({ predicateIri }) => predicateIri);

	const writeValue = ({ valueKind, value }) => {
		const { termKind, ...literalFields } = valueKindByName[valueKind];
		return writeTerm(termKind === 'iri' ? { termKind, iri: value } : { termKind, lexicalForm: value, ...literalFields });
	};

	return ({ nodeList, edgeList }) => {
		const statements = collectStatements();
		const { faultList, sourceNodeList, ownerEdgeList, linkEdgeList, describeOwner } = sortGraph({ nodeList, edgeList });
		if (faultList.length > 0) {
			statements.faultList.push(...faultList);
			return statements;
		}

		const addTriple = ({ subjectIri, predicateIri, objectText }) =>
			statements.addKey(['triple', `<${subjectIri}> <${predicateIri}> ${objectText}`]);

		const readNode = (node) => {
			const { stableId, role, labels, propertyByName } = node;
			const { name, path, parentId, rdfTypeList = '[]', crossRefs = '[]', sourceErratum = '' } = propertyByName;
			const mistakeIdList = knownMistakeList.filter(({ subjectIri }) => subjectIri === stableId).map(({ mistakeId }) => mistakeId);

			statements.addKey(['node', stableId, role, labels.filter((label) => labelList.includes(label)), parentId, describeOwner(node)]);
			statements.addKey(['name', stableId, name, path]);
			JSON.parse(rdfTypeList).forEach((typeIri) =>
				addTriple({ subjectIri: stableId, predicateIri: rdfTypeIri, objectText: `<${typeIri}>` })
			);
			JSON.parse(crossRefs).forEach(({ raw, locator }) =>
				addTriple({ subjectIri: stableId, predicateIri: locator, objectText: `<${raw}>` })
			);
			carriedReadingList
				.filter(({ carriedName }) => propertyByName[carriedName] !== undefined)
				.forEach(({ carriedName, valueKind, predicateIri }) =>
					addTriple({ subjectIri: stableId, predicateIri, objectText: writeValue({ valueKind, value: propertyByName[carriedName] }) })
				);

			if (sourceErratum !== mistakeIdList.join(',')) {
				statements.addUnread(stableId, 'sourceErratum', sourceErratum);
			}
			statements.addUnreadOfNode({
				node,
				stableUriPropertyName,
				readNameList: [...readNameList, ...carriedReadingList.map(({ carriedName }) => carriedName)],
			});
		};

		const readLink = (edge) => {
			const { edgeType, fromStableId, toStableId } = edge;
			const predicateIriList = findPredicates(edge);
			if (predicateIriList.length !== 1) {
				statements.addUnread(edgeType, fromStableId, toStableId);
				return;
			}
			addTriple({ subjectIri: fromStableId, predicateIri: predicateIriList[0], objectText: `<${toStableId}>` });
			statements.addUnreadOfEdge({ edge, readNameList: edge.propertyByName.locator === predicateIriList[0] ? ['locator'] : [] });
		};

		sourceNodeList.forEach(readNode);
		ownerEdgeList.forEach((edge) => statements.addUnreadOfEdge({ edge }));
		linkEdgeList.forEach(readLink);
		return statements;
	};
};

module.exports = makeReadGraphStatements;
