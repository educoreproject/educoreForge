# Snapshot 01: DCMI Metadata Terms, 2020-01-20

**What it is.** DCMI's own publication of the `http://purl.org/dc/terms/` namespace, in its three serialisations, copied unmodified
from `https://www.dublincore.org/specifications/dublin-core/dcmi-terms/` on 2026-12-03 (odite P1b). The forge parses ONE file,
`dublin_core_terms.nt` (N-Triples). The other two ride as unparsed provenance.

**Version.** `DCMI Metadata Terms 2020-01-20`, from the specification page ("Identifier
http://dublincore.org/specifications/dublin-core/dcmi-terms/2020-01-20/ · Date Issued 2020-01-20"). The file's own
`dcterms:modified "2012-06-14"` is the namespace's last term change, not the release, so it is never the version.

**Acquisition class:** `machine-canonical-publication`: the standard body's own RDF of its namespace. `http://purl.org/dc/terms/`
asked for with `Accept: text/turtle` redirects to `dublin_core_terms.ttl`, byte-identical (sha256 13df4010…).

**Licence.** CC BY 4.0 (DCMI site footer). Attribution, title, the licence URL and "unmodified" are in `NOTICE` (TQ Q8, 2026-11-30).

| snapshot path | role | sha256 |
|---|---|---|
| dublin_core_terms.nt | the source (parsed): 700 triples, 0 blank nodes, 0 escapes | e377170fba243d07f31375ed1c85485c6b6566a6f2066ea8f0d7f56bdf47d994 |
| dublin_core_terms.ttl | the same namespace as Turtle, NOT parsed | 13df401072dd7015bf9d75162f3e41c8138075304b7b9cc1aa1e9c16db976797 |
| dublin_core_terms.rdf | the same as RDF/XML, NOT parsed | 61cb016bd7614e8dc46ce861b4c82a7f36dcf9a821f8b27dd0a07b06879760fa |
| NOTICE | CC BY 4.0 attribution | see SHA256SUMS |
| standardSourceLocation | version, evidence, upstream URL | see SHA256SUMS |

**The three files hold the same triples (measured, odite P1b survey Q1, 2026-12-03).** rdflib 7.6.0, in a scratch environment outside
the repository, parsed each file with its own parser (nt, turtle, xml): 700 triples each, 0 blank-node terms, and both `.nt`/`.ttl` and
`.nt`/`.rdf` are isomorphic with a set difference of 0 in each direction. The tree has no Turtle or RDF/XML parser, so no test re-proves
this; the hashes pin the bytes it was measured on. Evidence: `system/management/zNotesPlansDocs/odite/P1b/evidence/tripleSetComparison-120326.txt`.

**Acquisition recipe.**
`for f in nt ttl rdf; do curl -sSL -o dublin_core_terms.$f https://www.dublincore.org/specifications/dublin-core/dcmi-terms/dublin_core_terms.$f; done`,
then `shasum -a 256 dublin_core_terms.nt dublin_core_terms.ttl dublin_core_terms.rdf NOTICE standardSourceLocation > SHA256SUMS`.
Check with `shasum -c SHA256SUMS`. The hashes equal those P0 measured on 2026-11-30.

**A new DCMI release** goes in a NEW snapshot directory (`02`), pinned by `defaultSnapshot` in `parserDescriptor.ini`.
