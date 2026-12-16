# Snapshot 02 — EDUcore Enhanced Cockburn use cases, release 1.1 (format v0.11)

**What it is.** Release 1.1 of the use-case standard as this forge carries it: release 1.0's seven vetted cases unchanged, plus the ODITE
case (`uc:odite-payload-translation`, "ODITE Real-Time API Payload Translation"), plus three draft registry entries it needs (CTDLASN,
CASE, SCD). The release number is `1.1` (DECOROUS_INKWELL ruling Q-B, odite P4 step 0, 2026-12-02): a new number gives the forge a new
base block, so release 1.0's frozen block is never rewritten under its own name. The FORMAT is still `0.11` (the schema keeps its `$id`).

**The ODITE case is vetted.** VETTED 2026-12-02 under TQ's ruling Q31 (an accurate port of the author's text counts as vetted; author and
vetter of record: Goodell), on the evidence of `system/management/zNotesPlansDocs/odite/useCase/VETTING-portCheck-120226.md` and
`CHANGES-faithfulPort-120226.md`. It is ported from Annex A of the ODITE proposal. The file is the faithful copy BYTE FOR BYTE; its own
`$explanation` states the same vetting.

**The registry entries remain drafts** until authorized under the use-case standard (ratification Q9). They come from
`odite/useCase/resolutionRegistry-additions.json`, with one change ruled at P4 step 0 (Q-A): SCD is graph-anchored (graphSource `SCD`),
because the SCD forge is on main. EdFi is not added: no case cites it.

| snapshot path | relation to snapshot 01 / source | sha256 |
|---|---|---|
| cases/fs002Compilation.json | byte-identical to 01 | dfab11a8a4f31a6d943d5dd7e08092051175cc8594ea8dfaef4ca815ce756b82 |
| cases/fs002FederalReporting.json | byte-identical to 01 | f1762b6229a211eeb9421441a3713cff09d9de838a59a5432d6f180f5b7df5ea |
| cases/fs002PackageSubmission.json | byte-identical to 01 | 1a06e645be5c08539d818095f6d8ec323b30f02c5dbe97fef3f08149ae914c1f |
| cases/fs5003Confirmation.json | byte-identical to 01 | d154e07681e685a25ed8980ff79289234d60dbaeb251ff1fc0aea8b9e843dc00 |
| cases/lerIssuance.json | byte-identical to 01 | 6da0707d31913442504884cad2d9db842ccdded1a40c064158680ea34f6e488e |
| cases/lerIssuanceFromSLDS.json | byte-identical to 01 | 9a6c055cd47d61b53f3215036ee84b1411e59509a11a74c7f98a5d74857f7e14 |
| cases/workplaceTrainingRecognition.json | byte-identical to 01 | cefdeeee2c1569e6ec8a118465d34a70255c8cdb45b49c25ecfcd7a55a6a1bed |
| cases/oditePayloadTranslation.json | NEW: `odite/useCase/oditePayloadTranslation-faithful-120226.json`, byte for byte | 5946eaafb2061ea356086db7e5dc1c54aa4a5e06b2067e934c63865f25134de8 |
| formats/v011-schema.json | 01's schema, its two registry-key enums widened by CTDLASN, CASE, SCD (the schema ties the enum to the registry's key set) | 15a38098436d399a1aae7b48e5d0bbc6dde1c3539078e5c22028b3b113714118 |
| resolutionRegistry.json | 01's entries plus CTDLASN, CASE, SCD (graph-anchored, no shorthand), in 01's layout | aa31979182cef4e20c07f20b9cc29e87d485c9cd42c27e72d770389eddf7a244 |

**What the forge does with the new citations** (odite P4 DEVLOG, step 0). Each step's specification is a whole-standard citation: one
reference node per standard (`usecase:ref/CTDLASN`, `…/CEDS`, `…/SCD`, `…/CASE`), never walked by the use-case bridge. The two element
citations (`ceasn:Competency`, `case:CFItemDType`) are plain tokens, so no identity extension is needed; the bridge's citation facets
link each to the cited standard's exact node when a recipe names them.

**Acquisition recipe.** `cp -p 01/cases/*.json 02/cases/`; copy the faithful case to `02/cases/oditePayloadTranslation.json`; widen the
two `"W3C-DID"` enum sites of 01's schema by `"CTDLASN"`, `"CASE"`, `"SCD"`; append the three registry entries; then
`shasum -a 256 cases/*.json formats/v011-schema.json resolutionRegistry.json > SHA256SUMS` and `shasum -c SHA256SUMS`.

**Licence.** TQ's own standard (EDUcore); no licence hold.
