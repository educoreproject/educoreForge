# shape-check — the ontology's shapes, run against the graph

educoreOntologyForge Phase 6. EDUcore's ontology (`forges/educoredmeontology`, version 0.4) states its own rules as SHACL
shapes. This module runs ONE shape over ONE N-Triples slice of the graph's RDF view with pySHACL, an engine that shares no
code with ours. The build stage that runs every shape and writes their attestations is
`apps/graph-builder/lib/ontology-shapes-gate.js`; this README states the format both share.

## Pieces

| file | what it does |
|---|---|
| `shape-check.js` | `venvDirPathFor`, `ensureEnvironment`, `runShape`, `versionRefusalOf` (header comment has the signatures) |
| `lib/runShapes.py` | the Python runner: one shape, its focus nodes counted from the shape's own targets, every violation |
| `pinnedPythonPackageList.json` | rdflib 7.6.0, pyshacl 0.40.2: checked on EVERY run, refused by name if they differ |
| `lib/identityGrouping.js` | the identity rule as one grouped Cypher statement, and its agreement with `edc:MeaningIdentityShape` |
| `identityRule.json` | which shape's slots are identity, and the separators of the identity text |
| `test/test-shapeCheck.js` | every active shape on a real slice and on the same slice with one planted fault |

The Python environment lives at `[ontologyShapeCheck] shapeCheckVenvDirPath` in `graphBuilder.ini`, kept apart from
`[independentCheck]` (lib/rdf-independent-check) so neither check disturbs the other. It is made on first use. Absent,
the setting is refused by name; an unavailable check never reads as a passing one.

## The stage's rows

One row per TOP shape in the shapes file (a shape with an `sh:target*`): `ontologyShape:<shape curie>`, verdict pass or
fail for an active shape, notRun for a deactivated one. A manifest that holds no ontology base block gets one row,
`ontologyShape:stage`, notRun. Every row is ATTEST-ONLY (work order D13): `build.js` `failedGateRefusalFor` sets aside
rows whose gate name begins with `ontology-shapes-gate.js`'s `ATTEST_ONLY_GATE_NAME_PREFIX`, the one constant that decides
it; every other failed gate still stops the build.

`runSeconds` rides the row OBJECT (it reaches `gateAttestationRows.json` and the build log). The attestation finisher
copies only contract-declared fields, so it never reaches the graph: two runs over the same graph write byte-identical
`BuildAttestation` nodes.

## Which slice a shape reads

Each active shape reads the view slice of the terms it uses (lib/graph-view `exportShapeSlice`), except the shapes
`ontologyShapesGateRules.json` `sliceGroupList` puts in a group, which read one shared slice. The one group today is the
three claim shapes: a judgment enters the view only through `edc:reportsJudgment`, a term `edc:JudgmentShape` does not
use, so on a slice of its own terms it checked NOTHING and passed vacuously (measured on the demo graph, 2026-12-12).
Phase 1 and Phase 5 ran those three on one slice. The suite holds every active shape to a nonzero focus count on the
fixture graph, which holds every target, so a vacuous pass is a red test.

## The detail sentence

A row's `detail` is one sentence of `name=value` pairs joined by `; `, in a FIXED order per row kind. Every value is JSON:
a quoted string (so a `;`, `=` or `"` inside it is escaped, never read as a separator) or a whole number. It holds only
facts two runs over the same graph must agree on.

| row kind | fields, in order |
|---|---|
| `shapeRan` | `shape`, `verdict`, `focusNodeCount`, `violationCount`, `leftOut`, `method` |
| `identityShapeRan` | the same, then `identity` |
| `shapeNotRun` | `shape`, `verdict`, `reason` (the shape's own `edc:proof`) |
| `stageNotRun` | `stage`, `verdict`, `reason` |

- `focusNodeCount`: the nodes the shape targets in its slice; `violationCount`: pySHACL's results.
- `leftOut`: what the view could not address, `<row family>:<case> <count>` joined by `, ` (lib/graph-view
  `leftOutCaseList.json`), or `none`.
- `method`: pySHACL and rdflib versions, the ontology version, the slice's page size and identity sample size.
- `identity`: the grouped statement's count over EVERY meaning (non-term and term), its identities and duplicate groups,
  and whether it and the shape agree on the fixed sample, naming the difference when they do not.

Example:

```
shape="edc:ElementShape"; verdict="pass"; focusNodeCount=55; violationCount=0; leftOut="none"; method="pySHACL 0.40.2 with rdflib 7.6.0, ontology 0.4, over the graph-view slice of each shape (pageRowLimit 5000, identitySampleSize 1000)"
```

`ontology-shapes-gate.js` `detailSentenceOf` writes it and `detailFactsOf` reads it back (both refuse by name);
`apps/graph-builder/test/test-ontologyShapesGate.js` (a) holds them to each other for every row kind.

## The identity rule

`edc:MeaningIdentityShape` compares meanings pairwise in SPARQL, which cannot run over 131,835 meanings here. The grouped
statement keys every meaning by its hub and the elements filling its identity slots (the hub-named edges the shape uses,
read from the view rule) and counts groups; a group of two or more is a duplicate. Both run on the fixed identity sample
(the first 1000 meanings by `addressSignature`, graph-view's export plan), and must name the same meanings: the shape must
have checked every sampled meaning and reported exactly the ones the statement groups. A duplicate anywhere, or any
disagreement, fails the identity row.

## Running it alone

```
graphBuilder -ontologyShapeCheck --ontologyVersion=0.4 --outputDirPath=<dir>
             --containerName=<a running graph on this machine> | --queryCacheDirPathList=<dir>[,<dir>...]
             [--writeQueryCacheDirPath=<dir>]
```

Bolt READ sessions only; the port and credential are read from the container, never printed. A large graph needs
`NODE_OPTIONS=--max-old-space-size=12288`; Phase 1 measured ElementShape at about 155 s and 6.2 GB on the demo graph.
