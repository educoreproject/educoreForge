#!/usr/bin/env python3
# countEmbedTextsWithRdflib.py -- the INDEPENDENT count of the texts the EDUcoreDmeOntology forge embeds (educoreOntologyForge Phase 5,
# PERT_SAUCER, 2026-12-12). Written and committed BEFORE the forge declares any embed text, so its numbers cannot be read back from forge
# output. It shares no code with the forge: rdflib reads the two Turtle files, and the rule is the design authority's list (2026-12-12),
# restated here by PREDICATE, not by the forge's carried property names or roles:
#
#   the descriptive text of a subject the forge makes a node of (every IRI subject of either file) is each literal object of
#     skos:definition, rdfs:comment, skos:scopeNote, sh:message, dcterms:description
#   NOT labels or names (rdfs:label, skos:prefLabel, skos:notation), NOT the shapes' edc:proof or edc:statesRule (ruled OUT 2026-12-12:
#   8 of 0.4's 12 statesRule values are bare rule numbers), NOT addresses or codes.
#   a text is the literal's lexical form with surrounding white space removed; an empty text is no text.
#   one text node per DISTINCT text; one edge per distinct (text, subject) pair.
#
# A descriptive literal on a BLANK-node subject is reported (blankSubjectTextCount): the forge makes no node of a blank node.
#
# USAGE: <rdflib python> -I countEmbedTextsWithRdflib.py <directory holding the two .ttl files> [<output json path>]

import collections
import hashlib
import json
import sys

import rdflib
from rdflib import BNode, Literal, URIRef

FILE_NAME_LIST = ['educoreOntology.ttl', 'educoreOntologyShapes.ttl']
TEXT_PREDICATE_IRI_LIST = [
    'http://www.w3.org/2004/02/skos/core#definition',
    'http://www.w3.org/2000/01/rdf-schema#comment',
    'http://www.w3.org/2004/02/skos/core#scopeNote',
    'http://www.w3.org/ns/shacl#message',
    'http://purl.org/dc/terms/description',
]


def main():
    if len(sys.argv) < 2:
        sys.stderr.write('countEmbedTextsWithRdflib: REFUSED: name the directory holding the two .ttl files\n')
        sys.exit(1)
    sourceDirPath = sys.argv[1].rstrip('/')
    graph = rdflib.Graph()
    sha256ByFile = {}
    for fileName in FILE_NAME_LIST:
        filePath = sourceDirPath + '/' + fileName
        with open(filePath, 'rb') as fileHandle:
            sha256ByFile[fileName] = hashlib.sha256(fileHandle.read()).hexdigest()
        graph.parse(filePath, format='turtle')

    textSet = set()
    pairSet = set()
    distinctTextSetByPredicate = collections.defaultdict(set)
    carrierCountByPredicate = collections.Counter()
    blankSubjectTextCount = 0
    emptyTextCount = 0
    problemList = []
    for predicateIri in TEXT_PREDICATE_IRI_LIST:
        for subjectTerm, objectTerm in graph.subject_objects(URIRef(predicateIri)):
            if not isinstance(objectTerm, Literal):
                problemList.append('%s %s has a non-literal object %s' % (subjectTerm.n3(), predicateIri, objectTerm.n3()))
                continue
            if isinstance(subjectTerm, BNode):
                blankSubjectTextCount += 1
                continue
            text = str(objectTerm).strip()
            if text == '':
                emptyTextCount += 1
                continue
            carrierCountByPredicate[predicateIri] += 1
            distinctTextSetByPredicate[predicateIri].add(text)
            textSet.add(text)
            pairSet.add((text, str(subjectTerm)))

    sharedTextList = sorted(text for text in textSet if len({subjectIri for pairText, subjectIri in pairSet if pairText == text}) > 1)
    result = {
        'derivedBy': 'countEmbedTextsWithRdflib.py, rdflib ' + rdflib.__version__ + ', sharing no code with the forge',
        'sourceSha256ByFile': sha256ByFile,
        'textPredicateIriList': TEXT_PREDICATE_IRI_LIST,
        'carrierCountByPredicate': dict(sorted(carrierCountByPredicate.items())),
        'distinctTextCountByPredicate': dict(sorted((predicateIri, len(textList)) for predicateIri, textList in distinctTextSetByPredicate.items())),
        'embedTextNodeCount': len(textSet),
        'embedsTextOfEdgeCount': len(pairSet),
        'textSharedBySubjectsList': sharedTextList,
        'blankSubjectTextCount': blankSubjectTextCount,
        'emptyTextCount': emptyTextCount,
        'problemList': problemList,
    }
    resultText = json.dumps(result, indent='\t') + '\n'
    if len(sys.argv) > 2:
        with open(sys.argv[2], 'w') as outputHandle:
            outputHandle.write(resultText)
    sys.stdout.write(resultText)
    sys.exit(1 if problemList else 0)


main()
