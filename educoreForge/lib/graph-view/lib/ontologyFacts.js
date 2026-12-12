'use strict';

// ontologyFacts.js — what the ontology's two Turtle files say, read through lib/turtle-reader (graph-view, ontology forge
// Phase 5). PURE and synchronous: no I/O; every function RETURNS { refusalText } or its result, never throws.
//
//   ontologyFactsOf({ ontologyTurtleText, shapesTurtleText }) → { refusalText } | ontologyFacts
//   ontologyFacts:
//     termFactsByIri       { <iri>: { iri, curie, firstLineNumber, typeIriList, rangeIriList, domainIriList, subClassOfIriList,
//                            subPropertyOfIriList, notationList, commentTextList, annotationList: [{ propertyIri, termKind,
//                            text }] } }   every IRI subject of the ONTOLOGY file; annotationList holds every edc: annotation
//                            whose local name begins graph, address or view (the view rule as data), each value as written
//     activeShapeIriList   every shape with a target that is not sh:deactivated true, in reading order
//     termUseList          [{ iri, curie, termKind, usedByShapeIriList }]: every term an active shape reaches (the walk below)
//     curieOf(iri)         the iri written with the ontology file's own prefixes (for names in refusals and reports)
//     ownNamespaceIri, headerIri, versionIri, iriByPrefix   the document's own namespace, address, owl:versionIRI and prefixes
//
// The shape walk is the spike's (apps/graph-builder/tools/ontologyViewSpike/lib/turtleFacts.py), restated over the reader's
// triples: a top shape is any subject of sh:targetClass, sh:targetNode, sh:targetSubjectsOf or sh:targetObjectsOf; the walk
// follows sh:property, sh:node, sh:or, sh:xone, sh:and, sh:not and sh:sparql (and the RDF lists they name), and notes every
// sh:targetClass and sh:class (a class), every sh:path member and every pair-constraint or target property (a property),
// every sh:in member and sh:hasValue (kind from the ontology), and every edc: term named inside a SPARQL constraint's text.
// The test compares the result with rdflib's, committed beside the test.

const path = require('path');
const turtleReader = require(path.join(__dirname, '..', '..', 'turtle-reader', 'turtle-reader'));

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const OWL = 'http://www.w3.org/2002/07/owl#';
const SH = 'http://www.w3.org/ns/shacl#';
const SKOS = 'http://www.w3.org/2004/02/skos/core#';

// the vocabulary of RDF, RDFS, OWL, SHACL and SKOS this module reads: W3C names, not facts of the ontology
const W3C_IRI = Object.freeze({
	type: `${RDF}type`, first: `${RDF}first`, rest: `${RDF}rest`, nil: `${RDF}nil`, rdfProperty: `${RDF}Property`,
	range: `${RDFS}range`, domain: `${RDFS}domain`, subClassOf: `${RDFS}subClassOf`, subPropertyOf: `${RDFS}subPropertyOf`, comment: `${RDFS}comment`, rdfsClass: `${RDFS}Class`,
	owlClass: `${OWL}Class`, objectProperty: `${OWL}ObjectProperty`, datatypeProperty: `${OWL}DatatypeProperty`, annotationProperty: `${OWL}AnnotationProperty`, ontology: `${OWL}Ontology`,
	notation: `${SKOS}notation`,
	targetClass: `${SH}targetClass`, targetNode: `${SH}targetNode`, targetSubjectsOf: `${SH}targetSubjectsOf`, targetObjectsOf: `${SH}targetObjectsOf`,
	deactivated: `${SH}deactivated`, shClass: `${SH}class`, path: `${SH}path`, shIn: `${SH}in`, hasValue: `${SH}hasValue`, select: `${SH}select`,
	equals: `${SH}equals`, disjoint: `${SH}disjoint`, lessThan: `${SH}lessThan`, lessThanOrEquals: `${SH}lessThanOrEquals`,
	property: `${SH}property`, node: `${SH}node`, or: `${SH}or`, xone: `${SH}xone`, and: `${SH}and`, not: `${SH}not`, sparql: `${SH}sparql`,
});
const TARGET_PREDICATE_IRI_LIST = Object.freeze([W3C_IRI.targetClass, W3C_IRI.targetNode, W3C_IRI.targetSubjectsOf, W3C_IRI.targetObjectsOf]);
const SHAPE_LINK_PREDICATE_IRI_LIST = Object.freeze([W3C_IRI.property, W3C_IRI.node, W3C_IRI.or, W3C_IRI.xone, W3C_IRI.and, W3C_IRI.not, W3C_IRI.sparql]);
const PROPERTY_PAIR_PREDICATE_IRI_LIST = Object.freeze([W3C_IRI.targetSubjectsOf, W3C_IRI.targetObjectsOf, W3C_IRI.equals, W3C_IRI.disjoint, W3C_IRI.lessThan, W3C_IRI.lessThanOrEquals]);
const PROPERTY_TYPE_IRI_LIST = Object.freeze([W3C_IRI.objectProperty, W3C_IRI.datatypeProperty, W3C_IRI.annotationProperty, W3C_IRI.rdfProperty]);

// the view rule's annotations are the edc: annotation properties whose local name begins graph, address or view
const VIEW_ANNOTATION_LOCAL_NAME_PATTERN = /^(graph|address|view)[A-Z]/;

const nodeNameOf = (term) => (term.termKind === 'iri' ? `<${term.iri}>` : `_:${term.blankNodeLabel}`);

const readBoth = ({ ontologyTurtleText, shapesTurtleText }) => {
	const ontologyRead = turtleReader.readTurtleText({ turtleText: ontologyTurtleText, sourceFileName: 'educoreOntology.ttl' });
	if (ontologyRead.refusalText !== undefined) {
		return { refusalText: `graph-view REFUSED: the ontology Turtle: ${ontologyRead.refusalText}` };
	}
	const shapesRead = turtleReader.readTurtleText({ turtleText: shapesTurtleText, sourceFileName: 'educoreOntologyShapes.ttl' });
	if (shapesRead.refusalText !== undefined) {
		return { refusalText: `graph-view REFUSED: the shapes Turtle: ${shapesRead.refusalText}` };
	}
	return { ontologyRead, shapesRead };
};

// the ontology's own namespace: the one prefix whose IRI begins the address of the document that types itself owl:Ontology
const ownNamespaceIriOf = (ontologyRead) => {
	const headerTriple = ontologyRead.tripleList.find((oneTriple) => oneTriple.predicateIri === W3C_IRI.type && oneTriple.objectTerm.termKind === 'iri' && oneTriple.objectTerm.iri === W3C_IRI.ontology);
	if (headerTriple === undefined) {
		return { refusalText: 'graph-view REFUSED: the ontology Turtle types no subject owl:Ontology, so its own namespace cannot be found' };
	}
	const namespaceList = Object.values(ontologyRead.iriByPrefix).filter((namespaceIri) => headerTriple.subjectTerm.iri.indexOf(namespaceIri) === 0);
	if (namespaceList.length !== 1) {
		return { refusalText: `graph-view REFUSED: ${namespaceList.length} declared prefixes begin the ontology's address ${headerTriple.subjectTerm.iri}; exactly one must` };
	}
	const versionTriple = ontologyRead.tripleList.find((oneTriple) => oneTriple.subjectTerm.termKind === 'iri' && oneTriple.subjectTerm.iri === headerTriple.subjectTerm.iri && oneTriple.predicateIri === `${OWL}versionIRI` && oneTriple.objectTerm.termKind === 'iri');
	if (versionTriple === undefined) {
		return { refusalText: `graph-view REFUSED: the ontology header ${headerTriple.subjectTerm.iri} states no owl:versionIRI, so the supplement for its version cannot be chosen` };
	}
	return { ownNamespaceIri: namespaceList[0], headerIri: headerTriple.subjectTerm.iri, versionIri: versionTriple.objectTerm.iri };
};

const curieMakerOf = (iriByPrefix) => {
	const prefixPairList = Object.entries(iriByPrefix).sort((left, right) => right[1].length - left[1].length);
	return (iri) => {
		const pair = prefixPairList.find((onePair) => iri.indexOf(onePair[1]) === 0 && iri.length > onePair[1].length);
		return pair === undefined ? iri : `${pair[0]}:${iri.slice(pair[1].length)}`;
	};
};

const termFactsOf = ({ ontologyRead, ownNamespaceIri }) => {
	const termFactsByIri = {};
	const factsFor = (iri, lineNumber) => {
		if (termFactsByIri[iri] === undefined) {
			termFactsByIri[iri] = { iri, firstLineNumber: lineNumber, typeIriList: [], rangeIriList: [], domainIriList: [], subClassOfIriList: [], subPropertyOfIriList: [], notationList: [], commentTextList: [], annotationList: [] };
		}
		return termFactsByIri[iri];
	};
	const listFieldByPredicateIri = { [W3C_IRI.type]: 'typeIriList', [W3C_IRI.range]: 'rangeIriList', [W3C_IRI.domain]: 'domainIriList', [W3C_IRI.subClassOf]: 'subClassOfIriList', [W3C_IRI.subPropertyOf]: 'subPropertyOfIriList' };
	ontologyRead.tripleList.forEach((oneTriple) => {
		if (oneTriple.subjectTerm.termKind !== 'iri') {
			return;
		}
		const facts = factsFor(oneTriple.subjectTerm.iri, oneTriple.lineNumber);
		const listFieldName = listFieldByPredicateIri[oneTriple.predicateIri];
		if (listFieldName !== undefined && oneTriple.objectTerm.termKind === 'iri') {
			facts[listFieldName].push(oneTriple.objectTerm.iri);
			return;
		}
		if (oneTriple.predicateIri === W3C_IRI.notation && oneTriple.objectTerm.termKind === 'literal') {
			facts.notationList.push(oneTriple.objectTerm.lexicalForm);
			return;
		}
		if (oneTriple.predicateIri === W3C_IRI.comment && oneTriple.objectTerm.termKind === 'literal') {
			facts.commentTextList.push(oneTriple.objectTerm.lexicalForm);
			return;
		}
		const isOwnAnnotation = oneTriple.predicateIri.indexOf(ownNamespaceIri) === 0 && VIEW_ANNOTATION_LOCAL_NAME_PATTERN.test(oneTriple.predicateIri.slice(ownNamespaceIri.length));
		if (isOwnAnnotation) {
			const objectText = oneTriple.objectTerm.termKind === 'iri' ? oneTriple.objectTerm.iri : oneTriple.objectTerm.lexicalForm;
			facts.annotationList.push({ propertyIri: oneTriple.predicateIri, termKind: oneTriple.objectTerm.termKind, text: objectText, lineNumber: oneTriple.lineNumber });
		}
	});
	return termFactsByIri;
};

const termKindOf = (termFactsByIri, iri) => {
	const typeIriList = (termFactsByIri[iri] || { typeIriList: [] }).typeIriList;
	if (typeIriList.indexOf(W3C_IRI.owlClass) !== -1 || typeIriList.indexOf(W3C_IRI.rdfsClass) !== -1) {
		return 'class';
	}
	return PROPERTY_TYPE_IRI_LIST.some((onePropertyTypeIri) => typeIriList.indexOf(onePropertyTypeIri) !== -1) ? 'property' : 'individual';
};

const shapeWalkOf = ({ shapesRead, termFactsByIri, ownNamespaceIri }) => {
	const objectListBySubjectAndPredicate = new Map();
	const subjectListByPredicate = new Map();
	shapesRead.tripleList.forEach((oneTriple) => {
		const subjectName = nodeNameOf(oneTriple.subjectTerm);
		const pairName = `${subjectName} ${oneTriple.predicateIri}`;
		objectListBySubjectAndPredicate.set(pairName, (objectListBySubjectAndPredicate.get(pairName) || []).concat([oneTriple.objectTerm]));
		if (!subjectListByPredicate.has(oneTriple.predicateIri)) {
			subjectListByPredicate.set(oneTriple.predicateIri, []);
		}
		if (!subjectListByPredicate.get(oneTriple.predicateIri).some((oneTerm) => nodeNameOf(oneTerm) === subjectName)) {
			subjectListByPredicate.get(oneTriple.predicateIri).push(oneTriple.subjectTerm);
		}
	});
	const objectsOf = (term, predicateIri) => objectListBySubjectAndPredicate.get(`${nodeNameOf(term)} ${predicateIri}`) || [];
	// a list head yields its members; anything else is itself (as rdflib's Collection walk in the spike)
	const membersOf = (term) => {
		if (term.termKind === 'iri' && term.iri === W3C_IRI.nil) {
			return [];
		}
		if (objectsOf(term, W3C_IRI.first).length === 0) {
			return [term];
		}
		const memberList = [];
		let cell = term;
		while (!(cell.termKind === 'iri' && cell.iri === W3C_IRI.nil)) {
			memberList.push(objectsOf(cell, W3C_IRI.first)[0]);
			cell = objectsOf(cell, W3C_IRI.rest)[0];
		}
		return memberList;
	};
	const isDeactivated = (term) => objectsOf(term, W3C_IRI.deactivated).some((oneTerm) => oneTerm.termKind === 'literal' && oneTerm.lexicalForm === 'true');
	const topShapeList = [];
	TARGET_PREDICATE_IRI_LIST.forEach((predicateIri) => (subjectListByPredicate.get(predicateIri) || []).forEach((oneTerm) => {
		if (!topShapeList.some((seenTerm) => nodeNameOf(seenTerm) === nodeNameOf(oneTerm))) {
			topShapeList.push(oneTerm);
		}
	}));
	const activeShapeList = topShapeList.filter((oneTerm) => !isDeactivated(oneTerm));
	const useByIri = new Map();
	const note = (iri, termKind, topShapeIri) => {
		if (!useByIri.has(iri)) {
			useByIri.set(iri, { iri, termKind, usedByShapeIriSet: new Set() });
		}
		useByIri.get(iri).usedByShapeIriSet.add(topShapeIri);
	};
	// a SPARQL constraint names a term by the shapes file's own prefix for the namespace, or by its full IRI
	const escapedOf = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
	const ownPrefixNameList = Object.keys(shapesRead.iriByPrefix).filter((prefixName) => shapesRead.iriByPrefix[prefixName] === ownNamespaceIri);
	const sparqlTermPattern = new RegExp(`(?:\\b(?:${ownPrefixNameList.map(escapedOf).join('|') || '(?!)'}):([A-Za-z][A-Za-z0-9]*)|<${escapedOf(ownNamespaceIri)}([A-Za-z][A-Za-z0-9]*)>)`, 'g');
	activeShapeList.forEach((topShape) => {
		const todoList = [topShape];
		const seenNameSet = new Set();
		while (todoList.length > 0) {
			const shapeTerm = todoList.pop();
			if (seenNameSet.has(nodeNameOf(shapeTerm)) || isDeactivated(shapeTerm)) {
				continue;
			}
			seenNameSet.add(nodeNameOf(shapeTerm));
			objectsOf(shapeTerm, W3C_IRI.targetClass).concat(objectsOf(shapeTerm, W3C_IRI.shClass)).filter((oneTerm) => oneTerm.termKind === 'iri').forEach((oneTerm) => note(oneTerm.iri, 'class', topShape.iri));
			PROPERTY_PAIR_PREDICATE_IRI_LIST.forEach((predicateIri) => objectsOf(shapeTerm, predicateIri).filter((oneTerm) => oneTerm.termKind === 'iri').forEach((oneTerm) => note(oneTerm.iri, 'property', topShape.iri)));
			objectsOf(shapeTerm, W3C_IRI.path).forEach((pathTerm) => membersOf(pathTerm).filter((oneTerm) => oneTerm.termKind === 'iri').forEach((oneTerm) => note(oneTerm.iri, 'property', topShape.iri)));
			objectsOf(shapeTerm, W3C_IRI.shIn).forEach((listTerm) => membersOf(listTerm).filter((oneTerm) => oneTerm.termKind === 'iri').forEach((oneTerm) => note(oneTerm.iri, termKindOf(termFactsByIri, oneTerm.iri), topShape.iri)));
			objectsOf(shapeTerm, W3C_IRI.hasValue).filter((oneTerm) => oneTerm.termKind === 'iri').forEach((oneTerm) => note(oneTerm.iri, termKindOf(termFactsByIri, oneTerm.iri), topShape.iri));
			objectsOf(shapeTerm, W3C_IRI.select).filter((oneTerm) => oneTerm.termKind === 'literal').forEach((selectTerm) => {
				[...selectTerm.lexicalForm.matchAll(sparqlTermPattern)].forEach((oneMatch) => {
					const termIri = `${ownNamespaceIri}${oneMatch[1] || oneMatch[2]}`;
					note(termIri, termKindOf(termFactsByIri, termIri), topShape.iri);
				});
			});
			SHAPE_LINK_PREDICATE_IRI_LIST.forEach((predicateIri) => objectsOf(shapeTerm, predicateIri).forEach((linkedTerm) => membersOf(linkedTerm).forEach((oneTerm) => todoList.push(oneTerm))));
		}
	});
	const termUseList = [...useByIri.values()].map((oneUse) => ({ iri: oneUse.iri, termKind: oneUse.termKind, usedByShapeIriList: [...oneUse.usedByShapeIriSet].sort() })).sort((left, right) => (left.iri < right.iri ? -1 : 1));
	return { activeShapeIriList: activeShapeList.map((oneTerm) => oneTerm.iri), deactivatedShapeIriList: topShapeList.filter(isDeactivated).map((oneTerm) => oneTerm.iri), termUseList };
};

const ontologyFactsOf = ({ ontologyTurtleText, shapesTurtleText } = {}) => {
	if (typeof ontologyTurtleText !== 'string' || typeof shapesTurtleText !== 'string') {
		return { refusalText: 'graph-view REFUSED: ontologyTurtleText and shapesTurtleText are both required (the text of the two Turtle files); there is no default' };
	}
	const readPair = readBoth({ ontologyTurtleText, shapesTurtleText });
	if (readPair.refusalText !== undefined) {
		return readPair;
	}
	const namespace = ownNamespaceIriOf(readPair.ontologyRead);
	if (namespace.refusalText !== undefined) {
		return namespace;
	}
	const curieOf = curieMakerOf({ ...readPair.shapesRead.iriByPrefix, ...readPair.ontologyRead.iriByPrefix });
	const termFactsByIri = termFactsOf({ ontologyRead: readPair.ontologyRead, ownNamespaceIri: namespace.ownNamespaceIri });
	Object.values(termFactsByIri).forEach((oneFacts) => {
		oneFacts.curie = curieOf(oneFacts.iri);
	});
	const walk = shapeWalkOf({ shapesRead: readPair.shapesRead, termFactsByIri, ownNamespaceIri: namespace.ownNamespaceIri });
	return {
		ownNamespaceIri: namespace.ownNamespaceIri,
		headerIri: namespace.headerIri,
		versionIri: namespace.versionIri,
		iriByPrefix: { ...readPair.shapesRead.iriByPrefix, ...readPair.ontologyRead.iriByPrefix },
		termFactsByIri,
		activeShapeIriList: walk.activeShapeIriList,
		deactivatedShapeIriList: walk.deactivatedShapeIriList,
		termUseList: walk.termUseList.map((oneUse) => ({ ...oneUse, curie: curieOf(oneUse.iri) })),
		curieOf,
		termKindOf: (iri) => termKindOf(termFactsByIri, iri),
	};
};

module.exports = { ontologyFactsOf, W3C_IRI };
