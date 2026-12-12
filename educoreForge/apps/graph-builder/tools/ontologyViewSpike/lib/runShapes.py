#!/usr/bin/env python3
# runShapes.py — run named SHACL shapes from the ontology's shapes file on an N-Triples view slice with pySHACL, and report
# by MEASUREMENT (ontology forge Phase 1). Run with -I from the pinned venv (rdflib 7.6.0, pyshacl 0.40.2).
#
#   python -I runShapes.py   (one JSON object on stdin)
#     { "ontologyFilePath", "shapesFilePath", "dataFilePathList": [...], "shapeCurieList": ["edc:MeaningShape", ...],
#       "watchedFocusIriList": [...] }
#
# Prints one JSON object:
#   { conforms, violationCount, violationCountByTopShape, exampleListByTopShape (three each), watchedFocusReport
#     { focusIri: [topShape, ...] }, tripleCount, loadSeconds, validateSeconds, peakMemoryMegabytes, pyshaclVersion,
#     rdflibVersion, pythonVersion }
# The shapes graph handed to pySHACL holds ONLY the named shapes and what they reach (plus the sh:declare prefixes the SPARQL
# shapes need), so a shape not named is never run. The ontology is the ont_graph: pySHACL mixes it into the data so
# rdfs:subClassOf and the fixed-list individuals (edc:exact a edc:Relation) are visible, as the shapes assume.
# peakMemoryMegabytes is this process's ru_maxrss (bytes on macOS, kilobytes on Linux; converted for each).
import json
import platform
import resource
import sys
import time

import pyshacl
import rdflib
from rdflib import Graph, Literal, Namespace, RDF, URIRef
from rdflib.collection import Collection

SH = Namespace('http://www.w3.org/ns/shacl#')
EDC_NAMESPACE = 'https://w3id.org/EDUcore/'
LINK_PREDICATE_LIST = [SH.property, SH.node, SH['or'], SH.xone, SH['and'], SH['not'], SH.sparql]
EXAMPLE_COUNT = 3


def iriOfCurie(curieText):
	return URIRef(EDC_NAMESPACE + curieText[4:])


def curieOf(node):
	text = str(node)
	return 'edc:' + text[len(EDC_NAMESPACE):] if text.startswith(EDC_NAMESPACE) else text


def subShapesGraph(shapesGraph, topShapeList):
	out = Graph()
	todoList = list(topShapeList) + [o for o in shapesGraph.objects(None, SH.declare)] + [s for s in shapesGraph.subjects(SH.declare, None)]
	seenSet = set()
	while todoList:
		node = todoList.pop()
		if node in seenSet:
			continue
		seenSet.add(node)
		for s, p, o in shapesGraph.triples((node, None, None)):
			out.add((s, p, o))
			if not isinstance(o, Literal):
				todoList.append(o)
	return out


def topShapeIndexOf(shapesGraph, topShapeList):
	# every shape reachable from a top shape, mapped to the top shape(s) that reach it
	topByShape = {}
	for topShape in topShapeList:
		todoList = [topShape]
		seenSet = set()
		while todoList:
			node = todoList.pop()
			if node in seenSet:
				continue
			seenSet.add(node)
			topByShape.setdefault(node, set()).add(topShape)
			for oneLink in LINK_PREDICATE_LIST:
				for linked in shapesGraph.objects(node, oneLink):
					todoList.append(linked)
					if (linked, RDF.first, None) in shapesGraph:
						todoList.extend(Collection(shapesGraph, linked))
	return topByShape


def main():
	request = json.loads(sys.stdin.read())
	for requiredName in ['ontologyFilePath', 'shapesFilePath', 'dataFilePathList', 'shapeCurieList']:
		if requiredName not in request:
			sys.stderr.write('runShapes REFUSED: request lacks ' + requiredName + '\n')
			return 2
	ontologyGraph = Graph().parse(request['ontologyFilePath'], format='turtle')
	shapesGraph = Graph().parse(request['shapesFilePath'], format='turtle')
	strayCurieList = [c for c in request['shapeCurieList'] if not c.startswith('edc:')]
	if strayCurieList:
		sys.stderr.write('runShapes REFUSED: a shape is named by an edc: CURIE, got ' + ', '.join(strayCurieList) + '\n')
		return 2
	topShapeList = [iriOfCurie(c) for c in request['shapeCurieList']]
	for topShape in topShapeList:
		if (topShape, RDF.type, SH.NodeShape) not in shapesGraph:
			sys.stderr.write('runShapes REFUSED: ' + curieOf(topShape) + ' is not a sh:NodeShape in the shapes file\n')
			return 2
		if (topShape, SH.deactivated, Literal(True)) in shapesGraph:
			sys.stderr.write('runShapes REFUSED: ' + curieOf(topShape) + ' is sh:deactivated; a deactivated shape is attested notRun, never run\n')
			return 2
	loadStart = time.time()
	dataGraph = Graph()
	for dataFilePath in request['dataFilePathList']:
		dataGraph.parse(dataFilePath, format='nt')
	tripleCount = len(dataGraph)
	loadSeconds = time.time() - loadStart
	validateStart = time.time()
	conforms, resultsGraph, resultsText = pyshacl.validate(dataGraph, shacl_graph=subShapesGraph(shapesGraph, topShapeList), ont_graph=ontologyGraph, advanced=True, inference='none', allow_warnings=False)
	validateSeconds = time.time() - validateStart
	topByShape = topShapeIndexOf(shapesGraph, topShapeList)
	countByTop = {curieOf(t): 0 for t in topShapeList}
	exampleListByTop = {curieOf(t): [] for t in topShapeList}
	focusSetByTop = {curieOf(t): set() for t in topShapeList}
	watchedSet = set(request.get('watchedFocusIriList', []))
	watchedReport = {iri: [] for iri in watchedSet}
	violationCount = 0
	for result in resultsGraph.subjects(RDF.type, SH.ValidationResult):
		violationCount += 1
		sourceShape = resultsGraph.value(result, SH.sourceShape)
		focusNode = resultsGraph.value(result, SH.focusNode)
		message = resultsGraph.value(result, SH.resultMessage)
		for topShape in sorted(topByShape.get(sourceShape, {sourceShape}), key=str):
			topCurie = curieOf(topShape)
			countByTop[topCurie] = countByTop.get(topCurie, 0) + 1
			focusSetByTop.setdefault(topCurie, set()).add(str(focusNode))
			examples = exampleListByTop.setdefault(topCurie, [])
			if len(examples) < EXAMPLE_COUNT:
				examples.append({'focusNode': str(focusNode), 'sourceShape': curieOf(sourceShape), 'message': str(message)[:300]})
			if str(focusNode) in watchedSet and topCurie not in watchedReport[str(focusNode)]:
				watchedReport[str(focusNode)].append(topCurie)
	maxRss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
	peakMegabytes = maxRss / (1024 * 1024) if platform.system() == 'Darwin' else maxRss / 1024
	sys.stdout.write(json.dumps({
		'conforms': bool(conforms),
		'violationCount': violationCount,
		'violationCountByTopShape': countByTop,
		'exampleListByTopShape': exampleListByTop,
		'violatingFocusIriListByTopShape': {topCurie: sorted(focusSet) for topCurie, focusSet in focusSetByTop.items()},
		'watchedFocusReport': watchedReport,
		'tripleCount': tripleCount,
		'loadSeconds': round(loadSeconds, 1),
		'validateSeconds': round(validateSeconds, 1),
		'peakMemoryMegabytes': round(peakMegabytes),
		'pyshaclVersion': pyshacl.__version__,
		'rdflibVersion': rdflib.__version__,
		'pythonVersion': platform.python_version(),
	}))
	return 0


if __name__ == '__main__':
	sys.exit(main())
