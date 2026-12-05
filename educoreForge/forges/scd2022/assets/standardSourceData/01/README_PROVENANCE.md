# Snapshot 01: IEEE 1484.20.3-2022 SCD, the 2022 edition as open-source Markdown (scd-staging fbf2a0f6)

**What it is.** The community's open-source Markdown of IEEE 1484.20.3-2022 *Data Model for Shareable Competency Definitions*, as
the IEEE LTSC staging repository held it at commit `fbf2a0f674c9d027264b3e4aef44865db586d8db` (2026-03-23, "Added marrkdown of
1484.20.3-2022 standard contents"). The source is the community Markdown of the 2022 edition, **not the IEEE PDF**. The forge parses
one file, `1484.20.3-2022.md`, and reads Clause 5 (Tables 1 to 9: classes, properties, the two value vocabularies). This edition has
no Clause 8 term-identifier tables. Its Table 10, the namespace list in Clause 6, is not carried (ruling R3; see
`../../../README_identityRules.md`).

**The version label** is `1484.20.3-2022, open-source Markdown (scd-staging fbf2a0f6)` (DECOROUS_INKWELL, odite P1c GO,
2026-12-05). Line 3 of the Markdown says: "This opensource markdown file is not the consensus standard document." The label names
the edition, the form and the commit, so that no reader takes the graph for the IEEE publication.

**The same repository's later working draft** (scd-staging 439f092f) is forged separately by `forges/scd`. That draft is the
revision of this edition. The two editions are joined by declared `edc:revisedAs` edges (`../../../bridges/`).

**Acquisition class:** `human-artifact-snapshot` (RT-9), a human-authored transcription pinned at one commit.

**Licence.** Apache 2.0 (`LICENSE`, copied verbatim; `README.md` gives `SPDX-License-Identifier: Apache-2.0`). Whether that grant
covers the standard's own text is the open question that `forges/scd`'s snapshot already raises (critique pass 1, F10). It is
TQ's to settle and is not settled here. No NOTICE file is needed: the four companion files are byte-identical to the ones the draft
forge carries (P1c survey, section 1).

| snapshot path | role | sha256 |
|---|---|---|
| 1484.20.3-2022.md | the source (parsed) | f51cd489e1fb3796bde70ecf43cd7894c487fc63d93b1b6f6675f4cfbde9562d |
| LICENSE | Apache 2.0 | 6a8ab217260673f860a8364d1cf261256b78eca70c0ba00fca68f6a2dc58f9a5 |
| README.md | upstream README: licence statement, disclaimer | c3e787f3785598d802e31ee1191b66efbb159f270e0bc7630eb8b1156c1e8922 |
| AUTHORS.md, CONTRIBUTORS.md | upstream authors and contributors | see SHA256SUMS |
| scd_conceptual_model_image.png | upstream figure, NOT parsed | see SHA256SUMS |
| resources/* | upstream `resources/` at this commit, NOT parsed | see SHA256SUMS |

**Acquisition recipe.** `git clone https://opensource.ieee.org/ltsc/scd-staging.git && git -C scd-staging checkout fbf2a0f6`.
Then copy `1484.20.3-2022.md`, `LICENSE`, `README.md`, `AUTHORS.md`, `CONTRIBUTORS.md`, `scd_conceptual_model_image.png` and
`resources/*` (except the empty `.gitkeep`) with `cp -p`, write `standardSourceLocation`, and run
`shasum -a 256 <files> > SHA256SUMS`. Check with `shasum -c SHA256SUMS`.
