# ontologyViewSpike — the ontology forge's Phase 1 spike

A throwaway measurement, not a library. It answers one question before anything is built on it: can the graph's RDF view be
exported at full size and run through the EDUcoreDmeOntology 0.1 shapes with pySHACL, honestly and in reasonable time?
The work order is `educore/system/management/zNotesPlansDocs/educoreOntologyForge-workOrder-121126.md` (Phase 1); the report
is `educoreForge/system/management/zNotesPlansDocs/educoreOntologyForge-121126/PHASE1-report.md`.

## Run it

```
node runSpike.js --graph=DEMO_currentAll_261206 --ontology=0.2     # or --ontology=0.1; there is no default
```

It reads the demo graph only through `../demoQ.sh` (HTTP, `Access-Mode: READ`, the password read on the server and never
seen here), one statement at a time, 5,000 rows a page, and caches every answer under
`<spikeDataDirectoryPath>/queryCache/<graph>/`: a second run asks the server nothing. Delete that folder (to the Trash) to
ask again. Exports, planted copies and `runReport.json` go to `<spikeDataDirectoryPath>/runs/<graph>-<time>/`; they are large
and never committed.

## Python

`spikeConfig.json` names the interpreter: a venv at `educoreForge/system/dataStores/ontologyViewSpike/venv` with
rdflib 7.6.0 and pyshacl 0.40.2 (Python 3.14.6). Rebuild it with
`python3 -m venv <path> && <path>/bin/pip install rdflib==7.6.0 pyshacl==0.40.2`.
Every Python program here runs with `-I`.

## The pieces

| file | what it does |
|---|---|
| `graphViewRules.json` | THE VIEW RULE, as data: one row per term the active shapes use (and four terms the view needs), each saying where the term lives in the graph, and either which Turtle annotation supplies that (`turtleSuppliesList`) or what is not in the Turtle yet and the annotation that would carry it (`missingFromTurtleList`) |
| `lib/turtleFacts.py` | reads the ontology and shapes; lists the active shapes, every term they use, and the annotations on each term |
| `lib/viewRules.js` | checks the rule: well-formed, every used term has a row, every claimed annotation agrees with the Turtle |
| `lib/viewIri.js` | every address in the view: elements, meanings, assertions, judges and decision blocks from `lib/edc-uri` (`mint`, never `nodeIriFor`); hubs, standard versions and judgments under `urn:educore:view:` (D10; a judgment from judge + judged subject + meaning, never the relation) |
| `lib/ntriples.js` | N-Triples lines; refuses an IRI that is not one |
| `lib/meaningExporter.js`, `lib/claimExporter.js` | a graph row to its view lines, for the slice one shape uses |
| `lib/graphReader.js` | the paged, cached, no-retry road to the graph |
| `lib/graphQueries.js` | the read-only statements; the identity rule as a grouping |
| `lib/runShapes.py` | runs exactly the named shapes with pySHACL; measures time and peak memory |
| `lib/plantFaults.js` | the five planted faults, as a list |
| `runSpike.js` | the acceptance run |

## Tests

All local (no server); each proves one step and carries red twins, copies of the module with one planted fault that the
named check must catch:

```
for t in test/test-*.js; do node $t; done
```

The server half is the acceptance run itself.
