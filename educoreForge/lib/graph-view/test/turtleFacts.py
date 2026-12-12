#!/usr/bin/env python3
# CARRIED from apps/graph-builder/tools/ontologyViewSpike/lib/turtleFacts.py at cdde0834 (Phase 5, NIMBLE_MANTEL ruling 2026-12-12), unchanged below this line and the next,
# so the rdflib witness test/fixtures/rdflibWalk-0.4.json can be regenerated from the tree once the spike folder is removed.
# turtleFacts.py — what the two ontology Turtle files say, as JSON on stdout, for the view-rule spike
# (ontology forge Phase 1). Read-only. Run with -I from the pinned venv (rdflib 7.6.0).
#
#   python -I turtleFacts.py <ontology.ttl> <shapes.ttl>
#
# Prints { activeShapeList, deactivatedShapeList, termList, annotationByTerm, notationMemberList }:
#   termList            every class, property and individual REACHABLE from a shape that is not sh:deactivated, derived
#                       by walking the shapes graph (never listed by eye). A shape is a top-level shape when it has a
#                       target; the walk follows sh:property, sh:node, sh:or, sh:xone, sh:and, sh:not, sh:sparql and RDF
#                       lists. Terms named inside a SPARQL constraint's text are read from that text.
#   annotationByTerm    for each edc: term of the ontology: its physical-form annotations (edc:graphLabel, graphRoleValue,
#                       graphEdgeType, graphProperty), rdf:type, rdfs:range, rdfs:domain, and annotationValueListByProperty:
#                       every edc:graph*/address*/view* annotation (0.2's view rule as data), by property CURIE
#   notationMemberList  every individual with a skos:notation, with its classes: the fixed-list rule's input
import json
import re
import sys

from rdflib import Graph, Namespace, RDF, RDFS, URIRef, Literal
from rdflib.collection import Collection

SH = Namespace('http://www.w3.org/ns/shacl#')
EDC = Namespace('https://w3id.org/EDUcore/')
SKOS = Namespace('http://www.w3.org/2004/02/skos/core#')
OWL = Namespace('http://www.w3.org/2002/07/owl#')

PREFIX_BY_NAMESPACE = [
	('https://w3id.org/EDUcore/', 'edc:'),
	('http://www.w3.org/2004/02/skos/core#', 'skos:'),
	('http://www.w3.org/1999/02/22-rdf-syntax-ns#', 'rdf:'),
	('http://www.w3.org/2000/01/rdf-schema#', 'rdfs:'),
	('http://www.w3.org/2002/07/owl#', 'owl:'),
	('http://www.w3.org/2001/XMLSchema#', 'xsd:'),
	('http://purl.org/dc/terms/', 'dcterms:'),
	('http://www.w3.org/ns/prov#', 'prov:'),
	('https://w3id.org/sssom/', 'sssom:'),
]
SHAPE_LINK_PREDICATE_LIST = [SH.property, SH.node, SH['or'], SH.xone, SH['and'], SH['not'], SH.sparql]
# a predicate whose object is itself a property of the data: a target, or a pair constraint comparing two paths
PROPERTY_PAIR_PREDICATE_LIST = [SH.targetSubjectsOf, SH.targetObjectsOf, SH.equals, SH.disjoint, SH.lessThan, SH.lessThanOrEquals]
TARGET_PREDICATE_LIST = [SH.targetClass, SH.targetNode, SH.targetSubjectsOf, SH.targetObjectsOf]
SPARQL_TERM_PATTERN = re.compile(r'(?:\bedc:([A-Za-z][A-Za-z0-9]*)|<https://w3id\.org/EDUcore/([A-Za-z][A-Za-z0-9]*)>)')
PROPERTY_TYPE_LIST = [OWL.ObjectProperty, OWL.DatatypeProperty, OWL.AnnotationProperty, RDF.Property]


def curieOf(iri):
	text = str(iri)
	for namespaceText, prefixText in PREFIX_BY_NAMESPACE:
		if text.startswith(namespaceText):
			return prefixText + text[len(namespaceText):]
	return text


def listMembersOf(graph, listHead):
	return list(Collection(graph, listHead)) if (listHead, RDF.first, None) in graph or listHead == RDF.nil else [listHead]


def termKindOf(ontologyGraph, termIri):
	typeList = set(ontologyGraph.objects(termIri, RDF.type))
	if OWL.Class in typeList or RDFS.Class in typeList:
		return 'class'
	if any(onePropertyType in typeList for onePropertyType in PROPERTY_TYPE_LIST):
		return 'property'
	return 'individual'


def walkShapes(shapesGraph, ontologyGraph):
	topShapeList = sorted({s for p in TARGET_PREDICATE_LIST for s in shapesGraph.subjects(p, None)}, key=str)
	isDeactivated = lambda shapeNode: (shapeNode, SH.deactivated, Literal(True)) in shapesGraph
	activeShapeList = [s for s in topShapeList if not isDeactivated(s)]
	deactivatedShapeList = [s for s in topShapeList if isDeactivated(s)]
	usedByTerm = {}

	def note(termIri, kindText, shapeNode):
		row = usedByTerm.setdefault(str(termIri), {'term': curieOf(termIri), 'iri': str(termIri), 'kind': kindText, 'usedByShapeList': set()})
		row['usedByShapeList'].add(curieOf(shapeNode))

	for topShape in activeShapeList:
		todoList = [topShape]
		seenSet = set()
		while todoList:
			shapeNode = todoList.pop()
			if shapeNode in seenSet or isDeactivated(shapeNode):
				continue
			seenSet.add(shapeNode)
			for oneClass in shapesGraph.objects(shapeNode, SH.targetClass):
				note(oneClass, 'class', topShape)
			for oneClass in shapesGraph.objects(shapeNode, SH['class']):
				note(oneClass, 'class', topShape)
			for onePropertyPredicate in PROPERTY_PAIR_PREDICATE_LIST:
				for oneProperty in shapesGraph.objects(shapeNode, onePropertyPredicate):
					note(oneProperty, 'property', topShape)
			for onePath in shapesGraph.objects(shapeNode, SH.path):
				for oneProperty in listMembersOf(shapesGraph, onePath):
					note(oneProperty, 'property', topShape)
			for oneInList in shapesGraph.objects(shapeNode, SH['in']):
				for oneMember in listMembersOf(shapesGraph, oneInList):
					note(oneMember, termKindOf(ontologyGraph, oneMember), topShape)
			for oneMember in shapesGraph.objects(shapeNode, SH.hasValue):
				note(oneMember, termKindOf(ontologyGraph, oneMember), topShape)
			for selectText in shapesGraph.objects(shapeNode, SH.select):
				for curieName, iriName in SPARQL_TERM_PATTERN.findall(str(selectText)):
					termIri = EDC[curieName or iriName]
					note(termIri, termKindOf(ontologyGraph, termIri), topShape)
			for oneLink in SHAPE_LINK_PREDICATE_LIST:
				for linked in shapesGraph.objects(shapeNode, oneLink):
					todoList.extend(listMembersOf(shapesGraph, linked))
	termList = sorted(({**row, 'usedByShapeList': sorted(row['usedByShapeList'])} for row in usedByTerm.values()), key=lambda row: row['term'])
	return [curieOf(s) for s in activeShapeList], [curieOf(s) for s in deactivatedShapeList], termList


VIEW_RULE_ANNOTATION_PATTERN = re.compile(r'^https://w3id\.org/EDUcore/(graph|address|view)[A-Z]')


def viewRuleAnnotationsOf(ontologyGraph, termIri):
	valueListByProperty = {}
	for predicate, objectNode in ontologyGraph.predicate_objects(termIri):
		if VIEW_RULE_ANNOTATION_PATTERN.match(str(predicate)):
			valueText = curieOf(objectNode) if isinstance(objectNode, URIRef) else str(objectNode)
			valueListByProperty.setdefault(curieOf(predicate), []).append(valueText)
	return {propertyCurie: sorted(valueList) for propertyCurie, valueList in sorted(valueListByProperty.items())}


def annotationsOf(ontologyGraph):
	annotationByTerm = {}
	subjectSet = {s for s in ontologyGraph.subjects() if isinstance(s, URIRef)}
	for termIri in sorted(subjectSet, key=str):
		annotationByTerm[curieOf(termIri)] = {
			'graphLabelList': sorted(str(o) for o in ontologyGraph.objects(termIri, EDC.graphLabel)),
			'graphRoleValueList': sorted(str(o) for o in ontologyGraph.objects(termIri, EDC.graphRoleValue)),
			'graphEdgeTypeList': sorted(str(o) for o in ontologyGraph.objects(termIri, EDC.graphEdgeType)),
			'graphPropertyList': sorted(str(o) for o in ontologyGraph.objects(termIri, EDC.graphProperty)),
			'typeList': sorted(curieOf(o) for o in ontologyGraph.objects(termIri, RDF.type)),
			'rangeList': sorted(curieOf(o) for o in ontologyGraph.objects(termIri, RDFS.range)),
			'domainList': sorted(curieOf(o) for o in ontologyGraph.objects(termIri, RDFS.domain)),
			'subClassOfList': sorted(curieOf(o) for o in ontologyGraph.objects(termIri, RDFS.subClassOf) if isinstance(o, URIRef)),
			# every view-rule annotation (any edc: annotation property whose name begins graph, address or view: 0.2's
			# seventeen and 0.1's four), by its CURIE, each value as text (a term value as its CURIE)
			'annotationValueListByProperty': viewRuleAnnotationsOf(ontologyGraph, termIri),
		}
	return annotationByTerm


def notationMembersOf(ontologyGraph):
	return sorted(({'member': curieOf(s), 'iri': str(s), 'notation': str(o), 'classList': sorted(curieOf(c) for c in ontologyGraph.objects(s, RDF.type) if c != OWL.NamedIndividual)} for s, o in ontologyGraph.subject_objects(SKOS.notation)), key=lambda row: row['member'])


def main(argumentList):
	if len(argumentList) != 2:
		sys.stderr.write('turtleFacts.py REFUSED: two arguments are required: <ontology.ttl> <shapes.ttl>\n')
		return 2
	ontologyGraph = Graph().parse(argumentList[0], format='turtle')
	shapesGraph = Graph().parse(argumentList[1], format='turtle')
	activeShapeList, deactivatedShapeList, termList = walkShapes(shapesGraph, ontologyGraph)
	sys.stdout.write(json.dumps({
		'activeShapeList': activeShapeList,
		'deactivatedShapeList': deactivatedShapeList,
		'termList': termList,
		'annotationByTerm': annotationsOf(ontologyGraph),
		'notationMemberList': notationMembersOf(ontologyGraph),
	}, indent=1))
	return 0


if __name__ == '__main__':
	sys.exit(main(sys.argv[1:]))
