# graph-view

The graph's RDF view, read from the EDUcore ontology's own Turtle. Ontology forge Phase 5: the Phase 1 spike's rule
(`apps/graph-builder/tools/ontologyViewSpike/graphViewRules-v0.2.json`) moved out of JavaScript and JSON and into the
ontology, which since 0.2 states how each of its terms is carried in the property graph. This module reads that statement
and nothing else decides a triple.

```js
const graphView = require('lib/graph-view/graph-view.js');
const { viewRule } = graphView.loadViewRule({ ontologyTurtleText, shapesTurtleText });   // or { refusalText }
graphView.exportShapeSlice({ viewRule, shapeCurieList: ['edc:MeaningShape'], queryFunction, pageRowLimit: 5000, identitySampleSize: 1000 },
	(errorText, slice) => { /* slice.lineList: N-Triples; slice.leftOutList: what the scheme refused, by case */ });
```

`queryFunction({ cypherText }, callback(errorText, { rowList }))` is the caller's road to the graph (a bolt session in a
build; `apps/graph-builder/tools/demoQ.sh` for the demo server). The module asks one statement at a time and never writes:
every statement is checked to hold no write clause before it is asked.

## The rule, in words (normative)

1. **Which terms.** The view holds the terms some ACTIVE shape of the shapes file reaches (the walk follows `sh:property`,
   `sh:node`, `sh:or`, `sh:xone`, `sh:and`, `sh:not`, `sh:sparql` and the RDF lists they name; terms named inside a SPARQL
   constraint's text are read from that text), plus the address-bearing class a used property ranges over. On 0.4: 13 active
   shapes, 71 terms, 75 rule rows. `test/fixtures/rdflibWalk-0.4.json` is rdflib's walk (regenerate it with
   `test/turtleFacts.py`, carried from the Phase 1 spike); the test holds the two equal.
2. **How a class is carried**, read in this order from its annotations: `graphDerivedFromEdgeType` (derived from claim
   edges: the Judgment); `graphEdgeType`; `graphRoleValue` (the value of the node property the supplement names, `role`);
   `graphLabel` (one label, or two joined by `graphJoinEdgeType`, the record label being the one an `addressPart` names);
   a class whose subclasses carry role values (Element); a class whose members carry `skos:notation`.
   A **role value beats a label**: layer content carries the label `StandardLayer` but is typed by its role's class, never
   as a layer (the layer is its root, role `DmeLayerRoot`).
3. **How a property is carried**: `graphDerivation` (`edgeTypeNotation`: the relation, read from the edge type's notation
   member, or from `graphPropertyOnEdgeType` on the edge types `graphOnEdgeType` lists, `graphOtherwise` when absent;
   `judgment`: the claim reports a judgment); `graphEdgeEnd` (the claim edge's start or end); `graphEdgeType` with
   `graphSubjectEnd`; `graphProperty` with `graphPropertyOn` (`node` or `edge`) and `graphStoredAs` (`literal`, `notation`
   — the member of the range whose `skos:notation` is the stored string, `sourceKey` — the class of the range whose
   `graphNameProperty` is that property, `address` — the range's own address from the stored string), `graphLiftedTo`
   (an edge property written on the derived node), `graphStandardFrom` (a stored element id read within the standard
   another property names).
4. **Addresses.** Elements: `edcUri.mint` with the parts `addressPart` names (never `nodeIriFor`). Meanings, assertions,
   agents, decision blocks: the scheme kind `addressKind` names, from the stored IRI or the kind's single part. Things the
   scheme has no kind for (hub, standard version, judgment, standard layer, graph clue): `viewAddressTemplate`, each part
   encoded by `viewAddressEncoding` (`segmentEncoding`, the scheme's own segment rule: parentheses encoded, colons kept). The
   judgment's part is the lower-case hex sha256 of its `viewAddressHashInput`s' IRIs, one per line, in the order stated.
5. **Placeholders.** An edge type may hold `{HUB}`; `graphEdgeTypePlaceholder` says which hub property fills it.
6. **Refusal, not guessing.** An annotation this module does not know (`annotationVocabulary.json`), a value outside a closed
   list, a literal where an IRI is read (or the reverse), a class with no readable carrier, a stored string that is the
   notation of no member or of two: each is refused by name, with the term and the line.
7. **Left out, named.** A thing whose address kind exists but REFUSES it (an element whose stableId the scheme cannot mint)
   is left out of the view with the claim that names it, matched to a case of `leftOutCaseList.json` with that case's reason.
   A refusal no case names is unexplained and fails the export. On the demo graph: 26 claims, 98 DCTERMS elements, 842 layer
   content (834 text repairs, 8 concepts), 4 W3C vocabulary terms.

## The supplement (0.4 only)

Three facts the 0.4 Turtle states only in prose or not at all are in `viewRuleSupplement-0.4.json`, each naming the
annotation that would carry it (ruling 2026-12-12, NIMBLE_MANTEL): the judgment's hash inputs `judge` and `meaning` (not
property names); `edc:question`, `edc:query`, `edc:caveat` are node literals; the role property is named `role` (used by 22
rows: 21 element classes and StandardLayer). 71 of 75 rows are read wholly from their own annotations; 4 (Judgment,
question, query, caveat) use the supplement. A supplement is read only for the `owl:versionIRI` it names, and a fact the
Turtle has since stated is refused as stale.

## What JavaScript and data still name, and why

- **`ForgedNode`** — the label on every node a forge makes, read from `lib/vocabulary/vocabulary.js`
  (`NODE_LABELS.FORGED_NODE`). It is the build's label, not a fact of the ontology: the ontology says what a node means, not
  which nodes a forge stamped. The claim page matches the judged subject among forged nodes.
- **The export plan** (`exportPlan.json`) — which populations of the graph a shape's slice is read from. It is not a fact
  of the view: it decides only what is READ, so a shape is exported without paging the whole graph; every line written is
  still the rule's. A shape it does not name is refused.
- **The left-out cases** (`leftOutCaseList.json`) — the scheme's refusal texts, matched by substring: a fact of the address
  scheme, not of the ontology.
- **Statement text** (`lib/graphStatements.js`) — Cypher built from the rule's names; no label, edge type or property name is
  written in it.
- **Annotation values** (`literal`, `notation`, `sourceKey`, `address`, `start`, `end`, `node`, `edge`) — the closed values of
  the annotation vocabulary, dispatched on in `lib/rowExporters.js`.

## Files

| file | what it holds |
|---|---|
| `graph-view.js` | the API: loadViewRule, prepareExport, readGraphFacts, readRowFamily, sliceOf, exportShapeSlice |
| `lib/ontologyFacts.js` | the Turtle read: term facts, own annotations, the shape walk |
| `lib/viewRule.js` | the rule: one row per term, its carrier and address |
| `lib/viewAddress.js` | addresses: minted elements, stored IRIs, view templates, the judgment hash |
| `lib/graphStatements.js` | the graph's names and the read-only statements |
| `lib/graphFamilies.js` | keyset paging (strictly increasing, else refused) and row shapes |
| `lib/rowExporters.js` | a row in, its lines out; a refused row writes nothing |
| `lib/ntriples.js` | N-Triples term and line writing (the spike's) |
| `annotationVocabulary.json`, `viewRuleSupplement-0.4.json`, `exportPlan.json`, `leftOutCaseList.json` | data, above |

## Tests

`node lib/graph-view/test/test-graphView.js` — pure. The rule from the 0.4 snapshot; the walk against rdflib; the four
work-order cases; the scheme spellings of the nine view-only addresses of the demo graph; left-out cases with their reasons
and absent from the triples; paging refusals. `test/fixtures/fixtureGraph.json` is a small graph cut from the demo graph
(`DEMO_currentAll_261206`), its expected lines checked against the spike's exports when it was cut; every answer in it is
keyed by the sha256 of its statement, so a change to any statement shows as a missing answer. Every section has planted
faults it was observed to catch.

The full comparison with the spike (all 13 shapes on the demo graph, equal after the nine-address respelling in
`test/fixtures/spikeRespelling-DEMO_currentAll_261206.json`) is recorded in PHASE5-report.md.
