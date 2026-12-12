# Snapshot 01: EDUcoreDmeOntology 0.1 (draft)

**What it is.** EDUcore's own ontology of its DME graph: `educoreOntology.ttl` (classes, properties and fixed lists, OWL 2 DL) and
`educoreOntologyShapes.ttl` (the rules, SHACL), written by JOCULAR_EASEL. One standard, one snapshot, two files (work order D7). Both
are copied unmodified from the authority copy in the educore project's notes folder on 2026-12-12 (educoreOntologyForge Phase 3,
COY_ETCHING). Under work order D8 this snapshot becomes the authority copy once Phase 3 passes. A programmer never edits the Turtle;
a problem found in it goes back to its author.

**Version.** `0.1`, the last segment of `educoreOntology.ttl`'s `owl:versionIRI <https://w3id.org/EDUcore/ontology/0.1>`. The shapes
file has no `owl:versionIRI`. The two files agree when their `owl:versionInfo` strings are equal (both say `"0.1 draft"`); the forge
refuses a snapshot where they differ, and a snapshot whose checksums differ from another snapshot that states the same version
(`README_identityRules.md`).

**Licence.** MIT. Both files state `dcterms:license <https://opensource.org/license/mit>` (TQ, 2026-12-12).

| snapshot path | role | sha256 |
|---|---|---|
| educoreOntology.ttl | the source (parsed): 928 triples | 30d8f8df060a72ba7e3010b6f9d3ba86afc18884fa30baaebceab68a2c5a472a |
| educoreOntologyShapes.ttl | the source (parsed): 482 triples | 3ec00d988e4610b52ca94c5ffe46e694552c63b9235a13022d61f2d0f9da7bc2 |
| standardSourceLocation | version, evidence, licence, where copied from | see SHA256SUMS |

The two Turtle hashes equal those `lib/turtle-reader/test/fixtures/ontology/SHA256SUMS` records: this is the text the reader was proven
on, triple for triple against rdflib 7.6.0 (928 and 482; Phase 2 report).

**Acquisition recipe.** `cp -p <educore>/system/management/zNotesPlansDocs/educoreOntology-v0.1/educoreOntology{,Shapes}.ttl .`, then
`shasum -a 256 educoreOntology.ttl educoreOntologyShapes.ttl standardSourceLocation > SHA256SUMS`. Check with `shasum -c SHA256SUMS`.

**A new version** (ontology 0.2, work order D9) goes in a NEW snapshot directory (`02`) with its new version label, pinned by
`defaultSnapshot` in `parserDescriptor.ini`.
