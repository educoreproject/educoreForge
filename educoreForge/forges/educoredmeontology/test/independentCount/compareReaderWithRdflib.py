#!/usr/bin/env python3
# compareReaderWithRdflib.py -- the shared Turtle reader's triples against rdflib's, TRIPLE BY TRIPLE, for one Turtle file (educoreOntologyForge
# Phase 5, step one; NIMBLE_MANTEL's addition A). It restates, for the forge's own snapshots, the method lib/turtle-reader's Phase 2 proof uses on
# its fixtures: rdflib reads the Turtle and the reader's N-Triples restatement; both go through rdflib.compare.to_isomorphic (blank nodes get
# structural canonical labels, so the comparison is exact and label-free) and graph_diff. ONE declared normalization: a plain literal is given
# xsd:string on both sides (RDF 1.1; rdflib leaves the datatype absent). Nothing else is normalized.
#
# USAGE: <rdflib python> -I compareReaderWithRdflib.py <turtle path> <n-triples path>   -> one JSON object on stdout, exit 0
import json
import sys

import rdflib
from rdflib import Graph, Literal
from rdflib.compare import graph_diff, to_isomorphic
from rdflib.namespace import XSD


def plainStringsTyped(graph):
    typedGraph = Graph()
    for subjectTerm, predicateTerm, objectTerm in graph:
        if isinstance(objectTerm, Literal) and objectTerm.datatype is None and objectTerm.language is None:
            objectTerm = Literal(str(objectTerm), datatype=XSD.string)
        typedGraph.add((subjectTerm, predicateTerm, objectTerm))
    return typedGraph


turtlePath, nTriplesPath = sys.argv[1], sys.argv[2]
rdflibGraph = Graph().parse(turtlePath, format='turtle')
readerGraph = Graph().parse(nTriplesPath, format='nt')
inBoth, onlyRdflib, onlyReader = graph_diff(to_isomorphic(plainStringsTyped(rdflibGraph)), to_isomorphic(plainStringsTyped(readerGraph)))
sampleFor = lambda graph: sorted(' '.join(oneTerm.n3() for oneTerm in oneTriple)[:300] for oneTriple in graph)[:10]
print(json.dumps({
    'rdflibVersion': rdflib.__version__,
    'rdflibTripleCount': len(rdflibGraph),
    'readerTripleCount': len(readerGraph),
    'inBothCount': len(inBoth),
    'inRdflibNotReaderCount': len(onlyRdflib),
    'inReaderNotRdflibCount': len(onlyReader),
    'inRdflibNotReaderSampleList': sampleFor(onlyRdflib),
    'inReaderNotRdflibSampleList': sampleFor(onlyReader),
}))
