# Snapshot 02: EDUcoreDmeOntology 0.4 (draft)

**What it is.** Ontology 0.4 of EDUcore's DME graph, `educoreOntology.ttl` (OWL 2 DL) and `educoreOntologyShapes.ttl` (SHACL), written by
JOCULAR_EASEL and copied unmodified from the authority folder on 2026-12-12 (educoreOntologyForge Phase 5, PERT_SAUCER). Versions 0.2 and
0.3 were never loaded: the Phase 5 brief rules that the forge goes from 0.1 straight to 0.4. A programmer never edits the Turtle.

**Version.** `0.4`, the last segment of `educoreOntology.ttl`'s `owl:versionIRI <https://w3id.org/EDUcore/ontologies/dme/0.4>`. The
document moved from `…/ontology` (0.1) to `…/ontologies/dme` (TQ, 2026-12-12), so a second EDUcore ontology has a place beside it; the
forge reads the address from the Turtle and holds no constant for it. Both files say `owl:versionInfo "0.4 draft"`.

**Licence.** MIT (`dcterms:license <https://opensource.org/license/mit>` in both files).

| snapshot path | role | sha256 |
|---|---|---|
| educoreOntology.ttl | the source (parsed): 1,063 triples | 5c1a9181edcd89abca02ddf596bdf39db617e5d7eb496e133a7939d96d826354 |
| educoreOntologyShapes.ttl | the source (parsed): 491 triples | d4ea9760b515db9166048d6c900ea96602c03262ee64ef05d23d55977a25846a |
| standardSourceLocation | version, evidence, licence, where copied from | see SHA256SUMS |

The two Turtle hashes are those NIMBLE_MANTEL checked on the authority copy on 2026-12-12 (Phase 5 brief, step one).

**Acquisition recipe.** `cp -p <educore>/system/management/zNotesPlansDocs/educoreOntology-v0.4/educoreOntology{,Shapes}.ttl .`, then
`shasum -a 256 educoreOntology.ttl educoreOntologyShapes.ttl standardSourceLocation > SHA256SUMS`. Check with `shasum -c SHA256SUMS`.
