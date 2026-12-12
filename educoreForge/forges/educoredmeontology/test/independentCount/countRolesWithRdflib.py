#!/usr/bin/env python3
# countRolesWithRdflib.py -- the INDEPENDENT role count for the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3, COY_ETCHING,
# 2026-12-12). Written and committed BEFORE any forge code exists, so its numbers cannot be read back from forge output.
#
# It shares no code with the forge: rdflib (not lib/turtle-reader) reads the two Turtle files, and the role rule below is the work
# order's D4/D6 restated here in its own words, deliberately in a DIFFERENT form from the forge's source profile where one exists
# (a concept is found by its skos:inScheme statement here, by its rdf:type in the forge; a borrowed term by its namespace).
#
#   one node per IRI subject of either file, in exactly one role:
#     the subject types owl:Ontology                           -> DmeSupport   (a document header, D6)
#     the subject's IRI is outside https://w3id.org/EDUcore/   -> DmeSupport   (a borrowed term, D6)
#     the subject types owl:Class                              -> DmeClass     (D4)
#     the subject types an OWL property kind                   -> DmeProperty  (D4: object, datatype or annotation property)
#     the subject types skos:ConceptScheme                     -> DmeOptionSet (D4)
#     the subject states skos:inScheme                         -> DmeOptionValue (D4: a concept)
#     the subject types a SHACL node shape, property shape or SPARQL constraint -> DmeSupport (D4)
#     the subject is untyped and states sh:prefix              -> DmeSupport   (a prefix declaration the SPARQL constraints use)
#   plus the standard's one DmeStandardRoot, which the framework builds.
# A subject that meets no rule, or more than one, is reported by name and the script exits 1.
#
# USAGE: <rdflib python> -I countRolesWithRdflib.py <directory holding the two .ttl files> [<output json path>]

import collections
import hashlib
import json
import sys

import rdflib
from rdflib import RDF, BNode, URIRef

OWN_NAMESPACE_IRI = 'https://w3id.org/EDUcore/'
FILE_NAME_LIST = ['educoreOntology.ttl', 'educoreOntologyShapes.ttl']
OWL = rdflib.Namespace('http://www.w3.org/2002/07/owl#')
SKOS = rdflib.Namespace('http://www.w3.org/2004/02/skos/core#')
SH = rdflib.Namespace('http://www.w3.org/ns/shacl#')
PROPERTY_KIND_SET = {OWL.ObjectProperty, OWL.DatatypeProperty, OWL.AnnotationProperty}
SHAPE_KIND_SET = {SH.NodeShape, SH.PropertyShape, SH.SPARQLConstraint}


def rolesOf(subjectIri, graph):
    typeSet = set(graph.objects(subjectIri, RDF.type))
    roleReasonList = []
    if OWL.Ontology in typeSet:
        roleReasonList.append(('DmeSupport', 'documentHeader'))
    elif not str(subjectIri).startswith(OWN_NAMESPACE_IRI):
        roleReasonList.append(('DmeSupport', 'borrowedTerm'))
    else:
        if OWL.Class in typeSet:
            roleReasonList.append(('DmeClass', 'owlClass'))
        if typeSet & PROPERTY_KIND_SET:
            roleReasonList.append(('DmeProperty', 'owlProperty'))
        if SKOS.ConceptScheme in typeSet:
            roleReasonList.append(('DmeOptionSet', 'conceptScheme'))
        if (subjectIri, SKOS.inScheme, None) in graph:
            roleReasonList.append(('DmeOptionValue', 'concept'))
        if typeSet & SHAPE_KIND_SET:
            roleReasonList.append(('DmeSupport', 'shaclShape'))
        if not typeSet and (subjectIri, SH.prefix, None) in graph:
            roleReasonList.append(('DmeSupport', 'prefixDeclaration'))
    return roleReasonList


def main():
    if len(sys.argv) < 2:
        sys.stderr.write('countRolesWithRdflib: REFUSED: name the directory holding the two .ttl files\n')
        sys.exit(1)
    sourceDirPath = sys.argv[1].rstrip('/')
    graph = rdflib.Graph()
    tripleCountByFile = {}
    sha256ByFile = {}
    for fileName in FILE_NAME_LIST:
        filePath = sourceDirPath + '/' + fileName
        with open(filePath, 'rb') as fileHandle:
            sha256ByFile[fileName] = hashlib.sha256(fileHandle.read()).hexdigest()
        fileGraph = rdflib.Graph()
        fileGraph.parse(filePath, format='turtle')
        tripleCountByFile[fileName] = len(fileGraph)
        for oneTriple in fileGraph:
            graph.add(oneTriple)

    namespaceManager = graph.namespace_manager
    subjectCountByType = collections.Counter()
    for subjectIri, typeIri in graph.subject_objects(RDF.type):
        subjectCountByType[typeIri.n3(namespaceManager)] += 1

    iriSubjectList = sorted({oneSubject for oneSubject in graph.subjects() if isinstance(oneSubject, URIRef)})
    blankSubjectCount = len({oneSubject for oneSubject in graph.subjects() if isinstance(oneSubject, BNode)})
    nodeCountByRole = collections.Counter({'DmeStandardRoot': 1})
    nodeCountByReason = collections.Counter()
    problemList = []
    for subjectIri in iriSubjectList:
        roleReasonList = rolesOf(subjectIri, graph)
        if len(roleReasonList) != 1:
            problemList.append('%s meets %d role rules: %s' % (subjectIri.n3(namespaceManager), len(roleReasonList), roleReasonList))
            continue
        nodeCountByRole[roleReasonList[0][0]] += 1
        nodeCountByReason[roleReasonList[0][1]] += 1

    result = {
        'derivedBy': 'countRolesWithRdflib.py, rdflib ' + rdflib.__version__ + ', sharing no code with the forge',
        'sourceSha256ByFile': sha256ByFile,
        'tripleCountByFile': tripleCountByFile,
        'iriSubjectCount': len(iriSubjectList),
        'blankNodeSubjectCount': blankSubjectCount,
        'subjectCountByRdfType': dict(sorted(subjectCountByType.items())),
        'nodeCountByRole': dict(sorted(nodeCountByRole.items())),
        'nodeCountByReason': dict(sorted(nodeCountByReason.items())),
        'nodeTotal': sum(nodeCountByRole.values()),
        'problemList': problemList,
    }
    resultText = json.dumps(result, indent='\t', sort_keys=False) + '\n'
    if len(sys.argv) > 2:
        with open(sys.argv[2], 'w') as outputHandle:
            outputHandle.write(resultText)
    sys.stdout.write(resultText)
    sys.exit(1 if problemList else 0)


main()
