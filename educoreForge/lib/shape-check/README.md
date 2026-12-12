# shape-check — the ontology's shapes, run against the graph

educoreOntologyForge Phase 6. EDUcore's ontology (`forges/educoredmeontology`, version 0.4) states its own rules as SHACL
shapes. This module runs ONE shape over ONE N-Triples slice of the graph's RDF view with pySHACL, an engine that shares no
code with ours. `graphBuilder -ontologyShapeCheck` (its body is `apps/graph-builder/lib/ontology-shapes-gate.js`) runs every
shape over a FINISHED graph and writes their verdicts to a run directory; this README states the format both share.

It is a verb, not a build stage (JOCULAR_EASEL's ruling, 2026-12-12). The view needs the nodes finish writes
(`StandardDefinition`, the usage patterns), so a check run inside a build before finish cannot build the element slices
and would check no graph clue; finishing is framework, which the campaign does not change.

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

## The rows

One row per TOP shape in the shapes file (a shape with an `sh:target*`): `ontologyShape:<shape curie>`, verdict pass or
fail for an active shape, notRun for a deactivated one. Which ontology: the graph's `StandardDefinition` whose
`sourceKey` is the ontology forge's declared `standardName` gives the version. A graph that holds none gets one row,
`ontologyShape:stage`, notRun (work order D12). A slice the view cannot build is a fail row for THAT shape with the view's
reason (D13: a failed shape never stops anything); the verb exits 0 and reports every row.

`runSeconds` rides beside the detail on the row object in `ontologyShapeRows.json`; the detail holds no time, so two
runs over the same graph write the same rows but for `runSeconds`.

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
| `shapeSliceRefused` | `shape`, `verdict` (fail), `sliceRefusal` (graph-view's refusal) |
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

## Running it

```
NODE_OPTIONS=--max-old-space-size=12288 node apps/graph-builder/graphBuilder.js -ontologyShapeCheck \
    --outputDirPath=<dir, required> \
    --containerName=<a running FINISHED graph on this machine> | --queryCacheDirPathList=<dir>[,<dir>...] \
    [--writeQueryCacheDirPath=<dir>]   (only with --containerName)
```

Bolt READ sessions only; the port and credential are read from the container, never printed. Writes
`<dir>/ontologyShapeRows.json` (the verdicts), `<dir>/ontologyShapeCheckReport.json` (run facts and per-shape evidence)
and `<dir>/ontologyShapeSlices/` (what pySHACL read); nothing to any graph. On the demo graph's size (131,835 meanings,
134,567 elements) it took 487 s with the slices from cache; ElementShape peaks at 6.1 GB (process 6.5 GB), so leave
about 7 GB free.
