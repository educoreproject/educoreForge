# DCMI Metadata Terms forge bundle: validation certificate (snapshot 01, DCMI 2020-01-20)

**DOMAIN, FIRST: "invented 0, lost 0" holds over 696 of the 700 triples of `dublin_core_terms.nt`, and over every term node (98).
The other 4 triples are omitted by declaration: the namespace node's 3 statements, and erratum E1.**

## Summary

| item | value |
|---|---|
| standard | DCMI Metadata Terms, the `http://purl.org/dc/terms/` namespace |
| version | `DCMI Metadata Terms 2020-01-20` (from the specification page; versionSource `provenance-file`) |
| source | DCMI's own `dublin_core_terms.nt`, sha256 `e377170f…d994`, unmodified (CC BY 4.0, `NOTICE`) |
| identity | the stableId IS the term IRI (`README_identityRules.md`) |
| graph | 99 nodes: root 1, DmeClass 22, DmeProperty 55, DmeSupport 21 (12 syntax and 9 vocabulary encoding schemes) |

The graph holds every term DCMI defines in `/terms/`: its definition, comment, label, issue date, type(s), its hierarchy within dcterms,
its range and domain hints within dcterms, and every link to another vocabulary verbatim (the 15 legacy `/elements/1.1/` terms,
rdfs:Literal, DCMI Type, FOAF, RFC and ISO pages). It relates no node to any other standard: SCD's own citations do that
(`forges/scd/bridges`).

## The counts

- **Edges, 167:** HAS_CLASS 22, HAS_PROPERTY 55, HAS_SUPPORT 21, SUBPROPERTY_OF 35, SUBCLASS_OF 8, REFERENCES 26
  (dcam:rangeIncludes 25, dcam:domainIncludes 1).
- **crossRefs, 84:** rdfs:subPropertyOf 46 (all to `/elements/1.1/`), rdfs:seeAlso 20, rdfs:range 13, rdfs:domain 3,
  rdfs:subClassOf 1, owl:equivalentProperty 1.
- **The round trip, on the graph double:** the source states 896 statements (700 triples, plus a structure and an identity
  statement for each of the 98 terms). 892 are compared and all match. 4 are explicitly omitted:
  - `namespaceNodeStatement` ×3: dcterms:title, dcterms:publisher and dcterms:modified on the namespace node itself. A new forge's
    root carries no extra property (`lib/forge-framework/rootNode.js`, `MIGRATING_BUNDLE_LIST`). A future framework allowance could
    carry them; that is a follow-up, not a defect.
  - `sourceErratum` ×1: E1, `dcterms:format dcam:rangeIncludes dcterms:Extent`, a term DCMI defines nowhere (`README_ERRATA.md`).
    The `format` node carries `sourceErratum: "E1"`.

## Round Trip Validation

The canonicaliser reads the `.nt` with its own line splitter: each line is one statement, `<s> <p> <o>` byte for byte. The emitter
reads only the graph and rebuilds each triple: types from `rdfTypeList`, literals from the carried properties, dcterms-to-dcterms
links from edges, links to other vocabularies from `crossRefs`. Every term must also have the right role, parent, single owning edge
from the root, name and path. A duplicate node, an unread property, wrong labels, another `_source`, a second root, a duplicated
edge and an undeclared edge property are faults.

Gates (`test/test-dctermsForge.js`, **46/46**: P0's 33 expectations, all seen red in the worktree first; P1b's 7 new assertions,
each seen red by inverting the code it guards; and 6 fixture self-checks, one per refusal fixture, that the fault really changed the source):
- refusals by name: a blank node, a foreign language tag, an unmapped type, an unread predicate, erratum E1 no longer stated, and a
  second dangling dcterms target;
- RED twins: a dropped SUBPROPERTY_OF edge (lost), a phantom Property (invented), a duplicate node (fault), an unread property
  (fault);
- determinism: two forges are byte-identical;
- one byte appended to the source: refused at intake, with both hashes named.

The build-level round trip over a DEV graph runs at the P1b gate (`recipes/oditeP1bGate.recipe.jsonc`).

## Known issues

- **E1:** DCMI lists `dcterms:Extent` as a range of `dcterms:format`, but defines no such term. The graph keeps the fact on the
  `format` node (`sourceErratum`) and draws no edge. If you need format's full range list, read it there.
- **The namespace node's 3 statements are not in the graph.** Their only content of use is DCMI's publisher IRI and the 2012-06-14
  date of the last term change; the release date is on the root as its version.
- **The `.ttl` and `.rdf` are not parsed.** They hold the same 700 triples (measured with rdflib, P1b survey Q1), but no test in the
  tree re-proves it.

## What the round trip's two sides still share

From `lib/dctermsSourceProfile.json`, the canonicaliser reads the source file name, the native namespace and the erratum list (to
mark the omissions). The emitter reads the namespace, the erratum list (to check each node's `sourceErratum`) and the declaration's
`stableUriPropertyName`. It restates the type→role and label table, the property→predicate table and the edge→predicate table itself.
A wrong erratum entry would be wrong on both sides; the walk guards it by refusing a declared erratum the snapshot does not state
exactly once.

## Provenance and more

`assets/standardSourceData/01/README_PROVENANCE.md` (fetch recipe and hashes), `README_identityRules.md`, `README_ERRATA.md`.
Build log: `system/management/zNotesPlansDocs/odite/P1b/DEVLOG-P1b.md`.
