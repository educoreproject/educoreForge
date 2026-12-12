# EDUcoreDmeOntology forge bundle: validation certificate (snapshot 01, version 0.1)

**Which snapshot.** Every number below is for **snapshot 01 (ontology 0.1)**, the Phase 3 build. Snapshot 02 (ontology 0.4) is now the
default; its numbers are in the section "Snapshot 02 (ontology 0.4)" at the end.

This graph is EDUcore's own ontology of the DME graph (`https://w3id.org/EDUcore/`, version 0.1), forged from its two Turtle files:
285 nodes. **Round trip validation passes: invented 0, lost 0, nothing omitted.** Round trip validation means the forge's graph was
read back, every triple of both files was rebuilt from it alone, and the result was compared with the files, statement by statement.

## Summary

| item | value |
|---|---|
| standard | EDUcoreDmeOntology, EDUcore's ontology of its own DME graph, with its SHACL shapes |
| version | `0.1`, from the ontology's own `owl:versionIRI` (both files say `owl:versionInfo "0.1 draft"`) |
| source | `educoreOntology.ttl` (928 triples, sha256 `30d8f8df…a472a`) and `educoreOntologyShapes.ttl` (482 triples, sha256 `3ec00d98…a7bc2`), copied unmodified from the educore project; MIT |
| identity | an own term's stableId is its CURIE as written (`edc:Meaning`); a borrowed term's is `educoredmeontology:borrowed/<curie>` with the CURIE as `termCurie` (Phase 5b); the full IRI is `termIri` (`README_identityRules.md`) |
| graph | 285 nodes: root 1, DmeClass 45, DmeProperty 76, DmeOptionSet 7, DmeOptionValue 32, DmeSupport 124 |
| build | recipe `educoredmeontologyOnlyRoundTrip`, `--vectorize=false`, manifest `4faa18aa3aafd49121b0d2d0a5afc9029613f78719bd37439f023d3ae732f53d` |

The graph holds every term the two files describe: the 45 classes, 76 properties, 7 concept schemes with their 32 concepts, the 100
SHACL shapes and constraints, the two document headers, the `edc:` prefix declaration, and the 21 terms of other vocabularies the
files describe (skos, dcterms, prov, vann, sssom), each under its file's header. Every label, definition, comment, notation and the
`graph*` annotations that say which graph labels, properties, edge types and role values a term stands for are on its node. It
relates no node to any other standard.

## The counts

- **Nodes by label:** Class 45; ObjectProperty 48, DatatypeProperty 21, AnnotationProperty 7; ConceptScheme 7, Concept 32;
  NodeShape 48, PropertyShape 48, SparqlConstraint 4; DocumentHeader 2, PrefixDeclaration 1, BorrowedTerm 21.
  The role counts equal an independent count made with rdflib before any forge code existed
  (`test/independentCount/independentRoleCounts.json`).
- **Edges, 586:** HAS_CLASS 45, HAS_PROPERTY 76, HAS_OPTION_SET 7, HAS_SUPPORT 124, HAS_VALUE 32, SUBCLASS_OF 33, SUBPROPERTY_OF 17,
  INVERSE_OF 6, REFERENCES 246 (sh:property 48, sh:path 47, rdfs:domain 47, rdfs:range 31, sh:class 29, sh:targetClass 12,
  edc:impliesClaimKind 11, sh:sparql 4, sh:prefixes 4, sh:hasValue 4, sh:not 2, sh:targetSubjectsOf 2, edc:correspondsTo 2,
  sh:equals 1, owl:imports 1, sh:declare 1).
- **crossRefs, 37:** statements to an IRI the files do not define, carried verbatim: rdfs:range xsd:string 20 and xsd:integer 1,
  sh:datatype xsd:string 3, edc:correspondsTo 9 (the five skos match properties and four sssom slots), dcterms:license 2,
  owl:versionIRI 1, rdfs:seeAlso 1.
- **The round trip:** each side states 2,120 statements: 1,268 triple statements (covering all 1,410 triples; an RDF collection is
  one statement that covers its head triple and its 142 cell triples), plus a structure, an identity and a file statement for each
  of the 284 terms. All 2,120 match. Nothing is omitted.

## Round Trip Validation

The source side reads both files with the repo's Turtle reader (`lib/turtle-reader`, proven triple for triple against rdflib) and
writes each triple in one canonical form. The graph side reads only the graph and rebuilds each triple from its own tables: types
from `rdfTypeList`, literals from the carried properties with their datatype or language, collections from the `*Json` lists,
`skos:inScheme` from HAS_VALUE, term-to-term statements from edges, everything else from `crossRefs`. Every term must also have the
right role, parent, single owning edge, name, path and file. A duplicate node, an unread property, wrong labels, another `_source`,
a second root, a duplicated edge or an undeclared edge property is a fault.

It ran twice: over the forge's output in memory (`test/test-educoredmeontologyForge.js`) and over the materialized DEV graph in the
build's round-trip stage (verdict: `roundTripClean true`, invented 0, lost 0, omitted 0). The suite also proves 20 refusals by
name (one per profile rule), the version rules, determinism, eight RED twins, and that a copy of the source missing one triple,
forged and judged against the original, reports exactly lost 1.

## Known issues

- **`graphBuilder -goldEvalCheck` refuses this build**, on one gate only: `embeddingCoverage reads "notRun", not pass —
  vectorize=false`. The work forbids vectors (D14), so no build makes them; the round-trip and forge-census gates it reads pass.
  A vectorized build would be needed before this graph joins a gold.
- **No node has a vector.** Semantic search over these nodes needs a vectorized build.
- **Statements about terms of other vocabularies are kept as text.** An `rdfs:range xsd:string` or an `edc:correspondsTo
  skos:exactMatch` is in `crossRefs`, not an edge, because the files do not define those terms.

## Provenance

Snapshot 01 is the two files as the Phase 2 reader was proven on them, copied from the educore project on 2026-12-12
(`assets/standardSourceData/01/README_PROVENANCE.md`; `SHA256SUMS`). They are not yet published at their `w3id.org` address, so the
root carries no source URL.

## For more information

`README_identityRules.md` (names, CURIEs, the naming rule, the version rules), `README_ERRATA.md` (none),
`system/management/zNotesPlansDocs/educoreOntologyForge-121126/PHASE3-report.md` (the build, step by step).

## Snapshot 02 (ontology 0.4)

Added in educoreOntologyForge Phase 5 (PERT_SAUCER, 2026-12-12). Snapshot 02 is the default (`parserDescriptor.ini`).

| item | value |
|---|---|
| version | `0.4`, from `owl:versionIRI <https://w3id.org/EDUcore/ontologies/dme/0.4>`; both files say `owl:versionInfo "0.4 draft"` |
| document address | `https://w3id.org/EDUcore/ontologies/dme` (shapes `…/dme/shapes`), read from the Turtle (TQ's ruling, 2026-12-12) |
| source | `educoreOntology.ttl` (1,063 triples, sha256 `5c1a9181…26354`) and `educoreOntologyShapes.ttl` (491 triples, sha256 `d4ea9760…5846a`), copied unmodified from the educore project's `educoreOntology-v0.4/`; MIT |
| graph | 307 nodes: root 1, DmeClass 45, DmeProperty 96, DmeOptionSet 7, DmeOptionValue 32, DmeSupport 126 |

- **What 0.4 adds to the graph:** 20 annotation properties (the view-rule vocabulary: `edc:graphStoredAs`, `edc:viewAddressTemplate` and
  the rest), one node shape and one SPARQL constraint, the view-rule annotations on the terms they describe (19 new carried properties;
  `edc:addressPart`, `edc:graphOnEdgeType` and `edc:graphDerivedFromEdgeType` are many-valued, carried as `*Json`), one REFERENCES edge
  for `edc:graphLiftedTo` (`edc:assertedBy` to `edc:Judgment`), and `owl:priorVersion` (to `…/dme/0.3`) in `crossRefs`.
- **Nodes by label:** Class 45; ObjectProperty 48, DatatypeProperty 21, AnnotationProperty 27; ConceptScheme 7, Concept 32; NodeShape 49,
  PropertyShape 48, SparqlConstraint 5; DocumentHeader 2, PrefixDeclaration 1, BorrowedTerm 21. The role counts equal an rdflib count
  committed before the forge first ran on 0.4 (`test/independentCount/independentRoleCounts-02.json`, commit 29be2e09).
- **Edges, 612:** HAS_CLASS 45, HAS_PROPERTY 96, HAS_OPTION_SET 7, HAS_SUPPORT 126, HAS_VALUE 32, SUBCLASS_OF 33, SUBPROPERTY_OF 17,
  INVERSE_OF 6, REFERENCES 250. **crossRefs, 38.**
- **The round trip, in memory over the graph double:** invented 0, lost 0, omitted 0. Planted: the `edc:graphLiftedTo` edge dropped is
  lost 1; one `edc:viewAddressTemplate` dropped is lost 1. Snapshot 01's forge output is byte-identical to Phase 3's (a test).
- **The reader on 0.4:** `test/test-readerAgainstRdflib.js` compares the shared reader with rdflib triple by triple on both files of both
  snapshots: 1,063 and 491 triples identical, zero only in either.
- **Embed-text nodes** (added after the first 02 build; `README_identityRules.md`, "Embed-text nodes"): 168 `DmeEmbedText` nodes and
  169 `EMBEDS_TEXT_OF` edges on snapshot 02, 147 and 148 on snapshot 01, equal to an rdflib count. The round trip ignores them (they
  restate no triple) and stays invented 0, lost 0 on both snapshots. Snapshot 01's numbers ABOVE are the Phase 3 build, before these
  nodes: Phase 3's manifest `4faa18aa…` no longer reproduces.
- **The DEV builds** of snapshot 02 (materialized graph, round-trip stage) are recorded in PHASE5-report.md.
