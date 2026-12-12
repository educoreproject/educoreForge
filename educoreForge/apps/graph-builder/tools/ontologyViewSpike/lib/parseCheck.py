#!/usr/bin/env python3
# parseCheck.py — read an N-Triples file with rdflib and print { tripleCount, literalList } as JSON (a second opinion on
# what lib/ntriples.js writes). Run with -I from the pinned venv.   python -I parseCheck.py <file.nt>
import json
import sys
from rdflib import Graph, Literal

graph = Graph().parse(sys.argv[1], format='nt')
sys.stdout.write(json.dumps({
	'tripleCount': len(graph),
	'literalList': sorted(str(o) for o in graph.objects() if isinstance(o, Literal)),
	'literalHasLanguageOrDatatypeList': sorted(str(o) for o in graph.objects() if isinstance(o, Literal) and (o.language is not None or (o.datatype is not None and str(o.datatype) != 'http://www.w3.org/2001/XMLSchema#string'))),
}))
