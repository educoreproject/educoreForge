#!/usr/bin/env python3
# runShapes.py — run ONE named SHACL shape of the ontology's shapes file over an N-Triples slice with pySHACL, and report by
# measurement (educoreOntologyForge Phase 6; the Phase 1 spike's runner, narrowed to one shape and widened to every
# violation). Run with -I from the pinned venv; shape-check.js checks the versions before every run.
#
#   python -I runShapes.py '<request JSON>'
#     { "requestKind": "packageVersionList" }
#         -> { "packageVersionList": [{ "packageName", "version" }], "pythonVersion" }
#     { "requestKind": "runShape", "ontologyFilePath", "shapesFilePath", "shapeIri", "dataFilePath" }
#         -> { shapeIri, conforms, focusNodeCount, violationCount, violationList [{ focusNode, resultPath, message,
#              sourceShape }], tripleCount, loadSeconds, validateSeconds, peakMemoryMegabytes }
# A refusal is one line on stderr and exit 2; nothing is printed to stdout then.
#
# The shapes graph handed to pySHACL holds ONLY the named shape and what it reaches (plus the sh:declare prefixes its SPARQL
# needs), so a shape not named is never run. The ontology is the ont_graph: pySHACL mixes it into the data so rdfs:subClassOf
# and the fixed-list individuals are visible, as the shapes assume. focusNodeCount is counted here, from the shape's own
# targets over the same mixed graph (SHACL 2.1.3: sh:targetNode, sh:targetClass with rdfs:subClassOf*, sh:targetSubjectsOf,
# sh:targetObjectsOf); any other target form is refused by name rather than counted as nothing.
import json
import platform
import resource
import sys
import time

import pyshacl
import rdflib
from rdflib import Graph, Literal, Namespace, RDF, RDFS, URIRef

SH = Namespace('http://www.w3.org/ns/shacl#')
KNOWN_TARGET_PREDICATE_LIST = [SH.targetNode, SH.targetClass, SH.targetSubjectsOf, SH.targetObjectsOf]
PACKAGE_MODULE_LIST = [('rdflib', rdflib), ('pyshacl', pyshacl)]


def refuse(text):
	sys.stderr.write('runShapes REFUSED: ' + text + '\n')
	return 2


def reachableShapesGraph(shapesGraph, topShape):
	out = Graph()
	todoList = [topShape] + [o for o in shapesGraph.objects(None, SH.declare)] + [s for s in shapesGraph.subjects(SH.declare, None)]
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


def classClosureOf(mixedGraph, classIri):
	closureSet = {classIri}
	todoList = [classIri]
	while todoList:
		oneClass = todoList.pop()
		for subClass in mixedGraph.subjects(RDFS.subClassOf, oneClass):
			if subClass not in closureSet:
				closureSet.add(subClass)
				todoList.append(subClass)
	return closureSet


def focusNodeSetOf(shapesGraph, topShape, mixedGraph):
	focusSet = set()
	for predicate, targetValue in shapesGraph.predicate_objects(topShape):
		if predicate == SH.targetNode:
			focusSet.add(targetValue)
		elif predicate == SH.targetClass:
			for oneClass in classClosureOf(mixedGraph, targetValue):
				focusSet.update(mixedGraph.subjects(RDF.type, oneClass))
		elif predicate == SH.targetSubjectsOf:
			focusSet.update(mixedGraph.subjects(targetValue, None))
		elif predicate == SH.targetObjectsOf:
			focusSet.update(o for o in mixedGraph.objects(None, targetValue))
		elif str(predicate).startswith(str(SH)) and str(predicate)[len(str(SH)):].startswith('target'):
			return None, str(predicate)
	return focusSet, None


def packageVersionList():
	return [{'packageName': packageName, 'version': module.__version__} for packageName, module in PACKAGE_MODULE_LIST]


def runShape(request):
	for requiredName in ['ontologyFilePath', 'shapesFilePath', 'shapeIri', 'dataFilePath']:
		if not isinstance(request.get(requiredName), str) or request.get(requiredName) == '':
			return None, refuse('a runShape request needs ' + requiredName + ' (a non-empty string); there is no default')
	ontologyGraph = Graph().parse(request['ontologyFilePath'], format='turtle')
	shapesGraph = Graph().parse(request['shapesFilePath'], format='turtle')
	topShape = URIRef(request['shapeIri'])
	if (topShape, RDF.type, SH.NodeShape) not in shapesGraph:
		return None, refuse(request['shapeIri'] + ' is not a sh:NodeShape in ' + request['shapesFilePath'])
	if (topShape, SH.deactivated, Literal(True)) in shapesGraph:
		return None, refuse(request['shapeIri'] + ' is sh:deactivated; a deactivated shape is attested notRun, never run')
	loadStart = time.time()
	dataGraph = Graph().parse(request['dataFilePath'], format='nt')
	tripleCount = len(dataGraph)
	loadSeconds = time.time() - loadStart
	focusNodeSet, unknownTarget = focusNodeSetOf(shapesGraph, topShape, dataGraph + ontologyGraph)
	if unknownTarget is not None:
		return None, refuse(request['shapeIri'] + ' names the target form ' + unknownTarget + ', which this runner does not count')
	validateStart = time.time()
	conforms, resultsGraph, resultsText = pyshacl.validate(dataGraph, shacl_graph=reachableShapesGraph(shapesGraph, topShape), ont_graph=ontologyGraph, advanced=True, inference='none', allow_warnings=False)
	validateSeconds = time.time() - validateStart
	violationList = []
	for result in resultsGraph.subjects(RDF.type, SH.ValidationResult):
		resultPath = resultsGraph.value(result, SH.resultPath)
		violationList.append({
			'focusNode': str(resultsGraph.value(result, SH.focusNode)),
			'resultPath': None if resultPath is None else str(resultPath),
			'message': str(resultsGraph.value(result, SH.resultMessage)),
			'sourceShape': str(resultsGraph.value(result, SH.sourceShape)),
		})
	violationList.sort(key=lambda one: (one['focusNode'], one['sourceShape'], one['resultPath'] or '', one['message']))
	maxRss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
	peakMegabytes = maxRss / (1024 * 1024) if platform.system() == 'Darwin' else maxRss / 1024
	return {
		'shapeIri': request['shapeIri'],
		'conforms': bool(conforms),
		'focusNodeCount': len(focusNodeSet),
		'violationCount': len(violationList),
		'violationList': violationList,
		'tripleCount': tripleCount,
		'loadSeconds': round(loadSeconds, 1),
		'validateSeconds': round(validateSeconds, 1),
		'peakMemoryMegabytes': round(peakMegabytes),
	}, 0


def main():
	if len(sys.argv) != 2:
		return refuse('one argument is required: the request as JSON')
	request = json.loads(sys.argv[1])
	if request.get('requestKind') == 'packageVersionList':
		sys.stdout.write(json.dumps({'packageVersionList': packageVersionList(), 'pythonVersion': platform.python_version()}))
		return 0
	if request.get('requestKind') == 'runShape':
		answer, exitCode = runShape(request)
		if answer is not None:
			sys.stdout.write(json.dumps(answer))
		return exitCode
	return refuse('requestKind must be packageVersionList or runShape, got ' + json.dumps(request.get('requestKind')))


if __name__ == '__main__':
	sys.exit(main())
