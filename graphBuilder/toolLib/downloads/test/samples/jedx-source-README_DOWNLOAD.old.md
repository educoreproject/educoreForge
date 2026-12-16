# JEDx — source, as the forge ingested it

JEDx (Jobs and Employment Data Exchange): the JEDx Open API Specification 1.0.0 (HR Open Standards Consortium), its four OpenAPI bundles' components.schemas as one data model (schemas, properties, code lists). Family JEDx, group JEDx, version 1.0.0, standardKey `jedx`.

- Graph: `GOLD_261030_useCases`
- Graph contract sha256: `f65db22ad18450dade497b56d8298002591dc47bcb9a568500fd2abcf6f2426d`
- Generated: 2026-10-30
- Source snapshot: forges/jedx/assets/standardSourceData/02 (its SHA256SUMS file has sha256 `a6728cb58ff74adb6023db862cf0468f0469cf0e17fea42e6fdbd1bee26de825`)
- Where this came from: The address this source was obtained from is not recorded.

## What this zip is

The source of this standard exactly as educoreForge's forge ingested it: the bytes of the pinned snapshot, unaltered. Before packaging, every file listed in the snapshot's own `SHA256SUMS` was checked against its sum; a mismatch would have stopped the packaging.

### `source/` — the standard's snapshot

- 5 file(s) checked against `SHA256SUMS`.
- Shipped beside them, not covered by the sums: `README_PROVENANCE.md`, `SHA256SUMS`.
- Left out: `licence/HR_Open_Standards_License_Agreement-cf2ff5d3.pdf`, `licence/SHA256SUMS` (JEDx snapshot 02: the HR Open License Agreement PDF, committed as a peer with its own SHA256SUMS; its required notices travel in README_PROVENANCE.md, which every source zip ships).
- Left out: `transportObjects/SHA256SUMS`, `transportObjects/code-sets.json`, `transportObjects/job_schema.jschema`, `transportObjects/organization_schema.jschema`, `transportObjects/schema_properties.xlsx`, `transportObjects/worker_compensation_report.jschema`, `transportObjects/worker_paid_hours_report.jschema`, `transportObjects/worker_schema.jschema` (JEDx snapshot 02: the publisher's newer, partial transport-objects JSON schemas, committed as a peer with their own SHA256SUMS for the record and never forged (forges/jedx/assets/standardSourceData/02/README_PROVENANCE.md)).

## Comparing it with the graph

The graph download for this standard holds the standard written back out of `GOLD_261030_useCases`, with the validation files. The round trip compares the two as statement sets, not as files. When it is clean (invented 0 and lost 0), the source and the graph download are **semantically equal**: within what the round trip models, they make the same statements. That is not a claim of byte-for-byte equality: a change that alters no modelled statement cannot be seen by this comparison.

What the round trip models, in its own words (its `semanticValidationLimit`):

> SEMANTIC round trip of a dereferenced OpenAPI data model (one or more files, every reference inlined) over its COMPRESSED form: each component once, with every site that is a copy of exactly one component (by content, its top description aside) replaced by that component's name and the site's own description; every other leaf at its JSON pointer; enum and required compared as sets; enumNames keyed by the member each names; each component's files. The body of a copy is not restated at its site: it is stated once, under its component. Structure is read back from the edges and node properties by the dereferenced keyword registry read backwards; a node property with no reading is invented. EXPLICITLY OMITTED and listed: each file outside components.schemas, any profile-excluded component, and the empty values and enum repeats the profile's statementOmissionDeclaration names. NOT modelled: member order, and derived values (names of untitled inline objects, path, depth, searchText, embed texts, referencedSchemaNames).

## Licence notices

This download is offered under the HR Open Standards Consortium License Agreement (May 1, 2014). `NOTICE.txt` carries its required notices verbatim and the permission on record; `licence/HR_Open_Standards_License_Agreement-cf2ff5d3.pdf` is a copy of the agreement.
