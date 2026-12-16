# CEDS — source, as the forge ingested it

Common Education Data Standards ontology (RDF/XML), with the Ontology Guide and text-repair layers. Family CEDS, group CEDS Ontology, version 14.0.0.0, standardKey `ceds`.

- Graph: `GOLD_261030_useCases`
- Graph contract sha256: `f65db22ad18450dade497b56d8298002591dc47bcb9a568500fd2abcf6f2426d`
- Generated: 2026-10-30
- Source snapshot: forges/ceds/assets/standardSourceData/01 (its SHA256SUMS file has sha256 `21bf1d1dc610c42d010fc75edc60b633f3faac0f50308bfa869b683759caa1bc`)
- Where this came from: Downloaded from <https://github.com/CEDStandards/CEDS-Ontology/blob/2cbe23964a373c37ec9dcd0620d6a97cbfa40074/src/CEDS-Ontology.rdf>. Note: commit 2cbe2396 of CEDStandards/CEDS-Ontology (2026-03-02, "Updating IRIs from ceds.ed.gov to w3id.org"). GitHub main is one commit ahead (4ef15304, 2026-05-17, a blank space in one skos:notation), so these bytes are one commit behind main. The address was found by matching bytes after the harvest, not recorded at it.

## What this zip is

The source of this standard exactly as educoreForge's forge ingested it: the bytes of the pinned snapshot, unaltered. Before packaging, every file listed in the snapshot's own `SHA256SUMS` was checked against its sum; a mismatch would have stopped the packaging.

### `source/` — the standard's snapshot

- 1 file(s) checked against `SHA256SUMS`.
- Shipped beside them, not covered by the sums: `README_PROVENANCE.md`, `SHA256SUMS`, `standardSourceLocation`.
- Left out: `.gitkeep` (an empty marker file that keeps the directory in git; not source).

### `source/layers/guide/` — the snapshot of the guide layer

- 4 file(s) checked against `SHA256SUMS`.
- Shipped beside them, not covered by the sums: `LICENSE`, `README_PROVENANCE.md`, `SHA256SUMS`, `layerSourceLocation`.

### `source/layers/textRepair/` — the snapshot of the textRepair layer

- 2 file(s) checked against `SHA256SUMS`.
- Shipped beside them, not covered by the sums: `LICENSE`, `README_PROVENANCE.md`, `SHA256SUMS`, `layerSourceLocation`.

## Comparing it with the graph

The graph download for this standard holds the standard written back out of `GOLD_261030_useCases`, with the validation files. The round trip compares the two as statement sets, not as files. When it is clean (invented 0 and lost 0), the source and the graph download are **semantically equal**: within what the round trip models, they make the same statements. That is not a claim of byte-for-byte equality: a change that alters no modelled statement cannot be seen by this comparison.

What the round trip models, in its own words (its `semanticValidationLimit`):

> SEMANTIC round-trip: canonical STATEMENT-SET equality between the pinned CEDS-Ontology.rdf and an RDF/XML emission compiled FROM THE GRAPH — not byte equality, and not completeness of CEDS beyond that snapshot. HOW THE TWO SIDES ARE MADE: the source side is the snapshot file; the emitted side is written by lib/roundTripCompiler.js, which reads the graph over bolt and never opens a source file (its requires are neo4j-driver and node built-ins; it does not touch the forge parser). BOTH files are then reduced by ONE canonicalizer (lib/roundTripCanonical.js), which never touches the graph — so the instrument cannot merely prove the forge agrees with itself, but the two sides do share the reducer. WHAT A STATEMENT IS (roundTripCanonical.js:197-205): the key (subject, predicate, objectKind, object, datatype, lang) with element names expanded through the document's own xmlns declarations, literal whitespace trimmed and collapsed, ORDER DISCARDED, and duplicates on each side COLLAPSED and counted; a node element's own name is a (subject, rdf:type, X) statement (rdf:Description asserts nothing). NESTED elements with no rdf:about of their own (the editHistory Collection) are addressed by a CONTENT-HASHED structural subject, NOT by position and NOT as rdf:first/rdf:rest lists. LAYER SCOPE: the compiler emits LAYER 1 ONLY (DmeStandardRoot/DmeClass/DmeProperty/DmeOptionSet/DmeOptionValue and SUBCLASS_OF/HAS_OPTION_SET/REFERENCES/HAS_VALUE); Layer 2 — HubReference/HubDefinition, addressSignature, embeddings, HAS_CEDS_*/IN_HUB — is never emitted, so lostTotal says NOTHING about the matching index. THE ARITHMETIC (A13): lostTotal IS contentGapTotal; the explicitly-omitted registry is EMPTY BY RULING, so lostTotal=0 means LITERALLY every source statement, as reduced above, was re-emitted from Layer 1, with no margin claimed anywhere; inventedTotal=0 means no emitted statement is absent from the source. WHAT IS NOT MODELLED, and is therefore INVISIBLE as loss rather than merely hard to see: (a) ORDER of anything — element order, editHistory entry order, and RDF list semantics; (b) a statement repeated in the source but present once in the graph (duplicates collapse to one on each side); (c) any RDF/XML written with attributes other than rdf:about / rdf:resource / rdf:datatype / xml:lang — property-attribute shorthand, rdf:ID, rdf:nodeID, xml:base-relative resolution — is not read by the walk (roundTripCanonical.js:211-251) and so mints no statement on EITHER side; (d) a top-level element with NO rdf:about mints no statement — it is COUNTED and rendered loudly (sourceTopLevelWithoutSubject, 0 in today's snapshot) but its content cannot be reported lost; (e) serialization: prefix choice, attribute order, indentation, the namespace block. A clean verdict is therefore a claim about the CANONICAL STATEMENT DOMAIN this reducer sees in the pinned snapshot, and about nothing else.
