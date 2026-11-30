# Snapshot 01: IEEE 1484.20.3 SCD, working draft at scd-staging 439f092f

**What it is.** The open-source Markdown of IEEE 1484.20.3 *Data Model for Shareable Competency Definitions*, as the IEEE LTSC
staging repository held it at commit `439f092fd98e29d61da24360e5dc47a36455b5dc` (2026-11-05, "Table 7 fix"). The forge parses one
file, `1484.20.3-2022.md`. From it, it reads Clause 5 (Tables 1 to 9: classes, properties, the two value vocabularies) and Clause 8
(Tables 11 to 20: the namespace table and each term's IRI).

**It is a draft.** Line 3 of the Markdown: "This opensource markdown file is not the consensus standard document." The README
calls the material "an unapproved draft of a proposed IEEE Standard". The version label is therefore `1484.20.3 working draft
2026-11-05 (439f092f)`. TQ ruled on 2026-11-30 that the working revision is what gets forged, not the 2022 published edition.

**Acquisition class:** `human-artifact-snapshot` (RT-9). The source is a human-authored working draft, pinned at one commit. It is not a
machine-canonical publication: the `scd` IRIs it assigns do not resolve yet (critique pass 1, F2: 404 on 2026-11-30).

**Licence.** Apache 2.0 (`LICENSE`, copied verbatim; `README.md` gives `SPDX-License-Identifier: Apache-2.0` and names `AUTHORS.md`,
which is carried, with `CONTRIBUTORS.md`). The README grants Apache 2.0 to "resources from this project". Whether that grant covers
the standard's text itself (line 3 of the Markdown links to the purchase page of the official standard) is a question for a person,
raised by critique pass 1 (F10) and left to TQ. It is not settled by this file.

| snapshot path | role | sha256 |
|---|---|---|
| 1484.20.3-2022.md | the source (parsed) | 1f97bddb94ef6043b0f80b731dadc7ff4b7273c7f390cdd168bde73c6a5efbe9 |
| LICENSE | Apache 2.0 | 6a8ab217260673f860a8364d1cf261256b78eca70c0ba00fca68f6a2dc58f9a5 |
| README.md | upstream README: licence statement, draft disclaimer | c3e787f3785598d802e31ee1191b66efbb159f270e0bc7630eb8b1156c1e8922 |
| AUTHORS.md | upstream authors, named by the README's copyright line | see SHA256SUMS |
| CONTRIBUTORS.md | upstream contributors | see SHA256SUMS |
| resources/* | upstream `resources/`, NOT parsed (see below) | see SHA256SUMS |

**The `resources/` folder is carried, not read** (odite P0 survey Q4, supervisor ruling P1-3). It holds three spreadsheets:
two earlier, smaller drafts of the Clause 5 tables (May and July 2026) and ADL's implementer profile. It also holds a 2024 JSON-LD
context, two samples and the figure. None of them states a term IRI, and `context.jsonld` contradicts Clause 8. The Markdown is
the source of truth. The spreadsheets are kept as the evidence for that verdict and for erratum D1 (`../../../README_ERRATA.md`).
Upstream also has an empty `resources/.gitkeep`, which is not copied.

**Acquisition recipe.** `git clone https://opensource.ieee.org/ltsc/scd-staging.git && git -C scd-staging checkout 439f092f`, then
copy `1484.20.3-2022.md`, `LICENSE`, `README.md`, `AUTHORS.md`, `CONTRIBUTORS.md` and `resources/*` (except `.gitkeep`) with `cp -p`, and write
`shasum -a 256 <files> > SHA256SUMS`. Check with `shasum -c SHA256SUMS`.

**A new commit** goes in a NEW snapshot directory (`02`), pinned by `defaultSnapshot` in `parserDescriptor.ini`. When IEEE approves
the revision, it is re-forged by the version-following method. The errata list is re-measured against the new commit: an erratum
that no longer matches its row refuses the forge until it is removed.
