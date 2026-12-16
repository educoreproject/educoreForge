'use strict';

// What the graph says, as statements of the kind that the source gives

const rdfIris = require('./rdfIris.json');

const readNameList = ['name', 'path', 'parentId', 'termIri', 'termCurie', 'sourceFileName', 'rdfTypeList', 'crossRefs'];

const makeReadGraphStatements = ({ collectStatements, sortGraph, writeTerm, sourceProfile, stableUriPropertyName }) => {
	const { borrowedNodeKind, nodeKindByTypeIri, nodeKindByPredicateIri, readingByPredicateIri } = sourceProfile;

	const pickReadings = (readingName) =>
		Object.entries(readingByPredicateIri)
			.filter(([, reading]) => reading[readingName])
			.map(([predicateIri, reading]) => ({ ...reading[readingName], predicateIri }));
	const textReadingList = pickReadings('text');
	const listReadingList = pickReadings('list');
	const linkReadingList = pickReadings('link');

	const labelList = [borrowedNodeKind, ...Object.values(nodeKindByTypeIri), ...Object.values(nodeKindByPredicateIri)].map(
		({ perStandardLabel }) => perStandardLabel
	);
	const carriedNameList = [...textReadingList, ...listReadingList].map(({ carriedName }) => carriedName);

	const writeIri = (iri) => writeTerm({ termKind: 'iri', iri });

	// an edge with a locator names its predicate; the other edge types have one predicate each
	const findPredicates = ({ edgeType, propertyByName: { locator } }) =>
		linkReadingList
			.filter((reading) => reading.edgeType === edgeType && (reading.hasLocator ? reading.predicateIri === locator : true))
			.map(({ predicateIri }) => predicateIri);

	return ({ nodeList, edgeList }) => {
		const statements = collectStatements();
		const { faultList, nodeByStableId, sourceNodeList, ownerEdgeList, linkEdgeList, describeOwner } = sortGraph({ nodeList, edgeList });
		if (faultList.length > 0) {
			statements.faultList.push(...faultList);
			return statements;
		}

		const addTriple = ({ subjectIri, predicateIri, objectText }) =>
			statements.addKey(['triple', `<${subjectIri}> <${predicateIri}> ${objectText}`]);
		const termIriOf = (stableId) => nodeByStableId.get(stableId).propertyByName.termIri;

		// --------------------------------------------------
		// A NODE

		const readNode = (node) => {
			const { stableId, role, labels, propertyByName } = node;
			const { name, path, parentId, termIri: subjectIri, termCurie, sourceFileName } = propertyByName;
			const { rdfTypeList = '[]', crossRefs = '[]' } = propertyByName;
			const isCarried = ({ carriedName }) => propertyByName[carriedName] !== undefined;

			statements.addKey(['node', stableId, role, labels.filter((label) => labelList.includes(label)), parentId, describeOwner(node)]);
			statements.addKey(['name', stableId, name, path]);
			statements.addKey(['file', stableId, sourceFileName]);
			if (termCurie !== undefined) {
				statements.addKey(['curie', stableId, termCurie]);
			}
			JSON.parse(rdfTypeList).forEach((typeIri) =>
				addTriple({ subjectIri, predicateIri: rdfIris.type, objectText: writeIri(typeIri) })
			);
			JSON.parse(crossRefs).forEach(({ raw, locator }) =>
				addTriple({ subjectIri, predicateIri: locator, objectText: writeIri(raw) })
			);
			textReadingList.filter(isCarried).forEach(({ carriedName, isMany, predicateIri, datatypeIri, languageTag }) => {
				const value = propertyByName[carriedName];
				(isMany ? JSON.parse(value) : [value]).forEach((lexicalForm) =>
					addTriple({ subjectIri, predicateIri, objectText: writeTerm({ termKind: 'literal', lexicalForm, datatypeIri, languageTag }) })
				);
			});
			listReadingList.filter(isCarried).forEach(({ carriedName, predicateIri }) =>
				addTriple({ subjectIri, predicateIri, objectText: `(${JSON.parse(propertyByName[carriedName]).map(writeIri).join(' ')})` })
			);
			statements.addUnreadOfNode({ node, stableUriPropertyName, readNameList: [...readNameList, ...carriedNameList] });
		};

		// --------------------------------------------------
		// THE EDGES

		// that a scheme holds a concept is a statement of the source; that the root or a header holds a node is not
		const readOwnerEdge = (edge) => {
			const { edgeType, fromStableId, toStableId } = edge;
			if (edgeType === 'HAS_VALUE') {
				addTriple({
					subjectIri: termIriOf(toStableId),
					predicateIri: rdfIris.inScheme,
					objectText: writeIri(termIriOf(fromStableId)),
				});
			}
			statements.addUnreadOfEdge({ edge });
		};

		const readLink = (edge) => {
			const { edgeType, fromStableId, toStableId, propertyByName } = edge;
			const [predicateIri, secondIri] = findPredicates(edge);
			if (!predicateIri || secondIri) {
				statements.addUnread(edgeType, fromStableId, toStableId);
				return;
			}
			addTriple({ subjectIri: termIriOf(fromStableId), predicateIri, objectText: writeIri(termIriOf(toStableId)) });
			statements.addUnreadOfEdge({ edge, readNameList: propertyByName.locator === predicateIri ? ['locator'] : [] });
		};

		sourceNodeList.forEach(readNode);
		ownerEdgeList.forEach(readOwnerEdge);
		linkEdgeList.forEach(readLink);
		return statements;
	};
};

module.exports = makeReadGraphStatements;
