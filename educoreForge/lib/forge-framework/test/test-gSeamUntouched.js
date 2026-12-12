#!/usr/bin/env node
'use strict';

// test-gSeamUntouched.js — G-SEAM-UNTOUCHED (SPEC-forgeFramework-v1.md §10.1; FR16; §11.14): the seam
// files are UNTOUCHED relative to the pre-migration reference — `git diff --stat <ref> -- <seam files>` is
// EMPTY. The reference is the F3a starting commit (ae41a89, HEAD when the Forge Framework order began);
// F3b re-points it at its own pre-migration tag. The file list is the SPEC's plus round-trip-stage.js
// (the stage that invokes every validator — a seam for the harness side). Twin: a comment touched in
// forger.js inside a SCRATCH WORKTREE (git worktree add … in os.tmpdir) → the diff is non-empty → red.
//
// Run: node lib/forge-framework/test/test-gSeamUntouched.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- G-SEAM-UNTOUCHED: git diff --stat against the pre-migration reference over the seam files is EMPTY

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 all conjuncts PASS and every conjunct was observed RED under its twin;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const toyScenario = require('./testSupport/toyScenario');
const { scenarioTwin } = require('./testSupport/twinFactories');
const { runGateFamily } = require('./testSupport/gateSuiteRunner');
const { makeTwinRegistry } = require('../roundTripHarness/twinRegistry');

const GATE_ID = 'G-SEAM-UNTOUCHED';
const twinRegistry = makeTwinRegistry();
const TREE_ROOT = path.resolve(toyScenario.FRAMEWORK_DIR, '..', '..');
// PHASE 2a RE-ANCHOR (SILVER_TIDE, 2026-08-29) — THE RULED MOVE R-HUB-1 EXISTS FOR.
// preEdfiMigration-081626 (428ca06) -> post2aHubDiscovery-082926 (7db272c).
//
// CAUSE, named in the gate's own data: SEAM_FILE_LIST pins apps/graph-builder/apps/forger/forger.js
// AND apps/graph-builder/lib/build.js, and Phase 2a is the FIRST phase to touch either since
// 2026-08-16. R-HUB-1 supersedes the D9 clause "build.js, forger, replay: untouched" for the hub
// dispatch site in forger.js and for the I7b refusal in build.js. Everything else in SEAM_FILE_LIST
// — shape-forged-graph, replay-engine, replay-block, replayManager, round-trip-stage — is untouched
// and this move does not license touching it.
//
// THE BASELINE MOVES; THE FILE LIST DOES NOT. SEAM_FILE_LIST is byte-identical.
//
// ⚠ THIS COMMIT IS PREDICTED TO TURN BG-NOSUB CONJUNCT (iii) RED, AND THAT IS CORRECT BEHAVIOUR,
// NOT A REGRESSION. (iii) demands the lib/forge-framework/ diff from its own anchor be EMPTY and it
// applies NO exclusion, while seamDiffEmpty EXCLUDES this very file — so the ruled edit lands inside
// (iii)'s watched set and outside seamDiffEmpty's. DEVLOG OPEN ITEM 8 predicted this collision from
// Phase 0 and the docket names the remedy: commit this move ALONE, tag at it, re-anchor (iii) to
// that tag, re-observe (iii)'s twin red. DO NOT add a test-gSeamUntouched.js exclusion to (iii) —
// its entire value since the Phase 0 re-anchor is that it admits NOTHING, and an exclusion hands
// back permanently the blind spot that re-anchor closed.
//
// PREVIOUS BASE, in full, so the move is legible without the log: preEdfiMigration-081626 @ 428ca06,
// the tag AMBER_TRAIL cut at F3a CLEARED HEAD before the Ed-Fi migration (F3b, ruling 03:20 #5);
// before F3b: ae41a89 (F3a start).
// ⚠ MOVED 2026-08-29 by WILD_SHARD (Phase 7, RULING FJ-P7-3). THE BASELINE MOVES; THE FILE LIST DOES
// NOT — SEAM_FILE_LIST is byte-identical across this commit.
//
// CAUSE, MEASURED WITH THIS GATE'S OWN COMMAND, and it is exactly ONE file of the seven:
//   git diff --stat post2aHubDiscovery-082926 -- <the 7 seam files>
//     apps/graph-builder/lib/build.js | 78 +++++
// build.js gains the pre-spend declaration-collision refusal that RULING FJ-P7-1 placed BEFORE PHASE A.
// Phase 7 migrates no forge; the other six seam files are untouched.
//
// ⚠ AND THIS EDIT NECESSARILY TURNS BG-NOSUB CONJUNCT (iii) RED, WHICH IS PREDICTED, NOT ACCIDENTAL.
// (iii) demands the lib/forge-framework/ diff from its anchor be EMPTY and applies NO exclusion, while
// seamDiffEmpty EXCLUDES this very file. So a ruled edit here lands inside (iii)'s watched set and
// outside seamDiffEmpty's — the collision DEVLOG open item 8 named in Phase 0 and Phase 2a paid. The
// ruled remedy is the same three steps: commit this move ALONE, tag at that commit, re-anchor (iii) to
// the tag and re-observe its twin red. NOT an exclusion for this file in (iii): its entire value is that
// it admits nothing.
//
// ═══ RE-ANCHOR, 2026-09-01 (GRANITE_ECHO), graphSelfDoc campaign close ═══
// post7OptInDiscriminator-082926 -> postGraphSelfDoc-090126 (4b122b0).
// Four authorised commits moved watched files past the old ref: 170e16a (Phase 6 prose), f87f7da +
// d0879c0 (versionFromStamp — the forge framework now reads the version from the stamp, which is
// exactly a seam file moving for a ruled reason), 4b122b0 (graphSelfDoc — build.js gained the finish
// call at materialize's tail). seamDiffEmpty is a "nothing has moved since" assertion and says
// nothing useful against a base that predates authorised moves.
// THE SEAM FILE LIST IS UNCHANGED — the baseline moves, the scope never widens — and the twin was
// re-observed red against THIS ref before the move was accepted.
// ═══ RE-ANCHOR, 2026-09-02 (TWILIGHT_ARROW), SIF via-conservation order ═══
// postGraphSelfDoc-090126 -> postSifViaConservation-090226 (dec08ad). Three of the seven seam files
// moved for ruled reasons: build.js and replayManager.js (the conservation gate at the harvest seam)
// and replay-engine.js (the merge now keys on the full property map so distinct-by-value edges
// survive). THE SEAM FILE LIST IS UNCHANGED — the baseline moves, the scope never widens — and the
// twin was re-observed red against THIS ref before the move was accepted.
// ═══ RE-ANCHOR, 2026-09-02 (TWILIGHT_ARROW), JOBS 5+6 ═══ three of the seven seam files moved for ruled
// reasons: build.js (artifact writer, bridge summary threading), replay-engine.js (shared identity guard
// and function), replayManager.js (conservation record, harvest keying). List unchanged; twin re-observed red.
// ═══ RE-ANCHOR, 2026-09-15 (RADIANT_QUEST), forge embed-text revision P8 (PLAN-forgeEmbedText-091426.md R-ET-6/7; HANDOFF decision 3) ═══
// postJudgeRegistryJob4b-090726 (ce33088) -> postEmbedTextP7-091526. PREVIOUS BASE IN FULL: postJudgeRegistryJob4b-090726 at ce33088,
// DAWN_TOWER's second JOB 4 re-anchor of 2026-09-07 (the line above this block, now history).
//
// CENSUS AT THE RE-ANCHOR, MEASURED WITH THIS GATE'S OWN COMMAND (git diff --stat postJudgeRegistryJob4b-090726 -- <the 7 seam
// files>), and it is exactly THREE of the seven, every one attributed to a commit by git log:
//   apps/graph-builder/lib/build.js                          |  32 +++-  021d1d7 — the NAMED SUBJECT SET flag (TQ's judge
//                                                                        refinement, 2026-09-10); BG seamDiffEmpty absorbed it at
//                                                                        postNamedSubjectSet-091026 and THIS gate never did
//   apps/graph-builder/apps/forger/lib/shape-forged-graph.js |  67 +++++- 7bfd1be — P4: the vector-slot lift, embedSourceProperty /
//                                                                        vectorPropertyName carried from the mint to the shaped node
//   lib/replay/replay-engine.js                              | 179 +++++ 7bfd1be, af8cfdc, b0f7d45 — P4: the vectorPropertyName
//                                                                        discriminator, the fourth pre-write guard (R-ET-37), the second
//                                                                        vector index (EMBED_TEXT_VECTOR), and one prose fix
// forger.js, replay-block.js, replayManager.js and round-trip-stage.js: UNTOUCHED (the campaign's loader change lives in
// replay-engine.js alone, as R-ET-8's site list said it would).
// THE SEAM FILE LIST IS UNCHANGED — the baseline moves, the scope never widens — and the twin was re-observed red against
// THIS ref before the move was accepted. The tag is cut ON the re-anchor commit (this file lives under lib/forge-framework/,
// which BG conjunct (iii) watches with no exclusion — TWILIGHT_ARROW's rule, 2026-09-03). The same commit moves the four BG
// anchors, for the reason recorded in test-bgNosub.js beside them.
// ═══ RE-ANCHOR, 2026-09-29 (IVORY_MIRROR; RULING EBONY_DREAM), SIF replacement phase B6 ═══
// postEmbedTextP7-091526 -> postB6GSeamUntouched-092926, the tag cut ON this re-anchor commit. CENSUS, MEASURED WITH THIS GATE'S
// OWN COMMAND (git diff --stat postEmbedTextP7-091526 -- <the 7 seam files>) at B6's head 3220f8b: exactly THREE of the seven,
// every one B6's own ruled change (commit 7047e35 — the relationship harvest selects by the producer-stated edge types):
//   apps/graph-builder/apps/replay-manager/replayManager.js  |  8 +++--   threads spec.edgeTypeList to the selector
//   apps/graph-builder/lib/build.js                          | 15 +++++++-- passes the block's harvestEdgeTypeList; refuses none
//   lib/replay/replay-engine.js                              | 36 ++++++++-- the optional edgeTypeList on the label selector
// forger.js, shape-forged-graph.js, replay-block.js and round-trip-stage.js: UNTOUCHED. THE SEAM FILE LIST IS UNCHANGED, no
// exclusion added; a fresh scratch red was observed against THIS tag (DEVLOG-B6). This file lives under lib/forge-framework/,
// which BG conjunct (iii) watches with no exclusion, so (iii) moves next, on its own commit.
// ═══ RE-ANCHOR, 2026-10-04 (VIOLET_OCEAN; mappingProvenance lane P, pre-authorised WORKORDER step 3) ═══
// postB6GSeamUntouched-092926 -> postMappingProvenancePGSeamUntouched-100426, the tag cut ON this re-anchor commit. CENSUS, MEASURED
// WITH THIS GATE'S OWN COMMAND (git diff --stat postB6GSeamUntouched-092926 -- <the 7 seam files>) at 680c4ed: exactly TWO of the
// seven, both lane P 3923467 (TQ, 2026-10-04: provenanceTier retired from mapping edges):
//   lib/replay/replay-engine.js                              | 41  GUARD 3: a mapping edge carries a valid mappingKind and NO
//                                                                   provenanceTier; every other edge keeps the tier rule
//   apps/graph-builder/apps/replay-manager/replayManager.js  |  4  injects debugMappingSource into the passport writer
// forger.js, build.js, shape-forged-graph.js, replay-block.js and round-trip-stage.js: UNTOUCHED. THE SEAM FILE LIST IS UNCHANGED,
// no exclusion added; the fresh red was observed in fleet f1 (DEVLOG-P). (iii) moves next, on its own commit.
// ═══ RE-ANCHOR, 2026-10-05 (EMERALD_OCEAN; leftovers lane R, pre-authorised WORKORDER-leftovers-100526 step 3) ═══
// postMappingProvenancePGSeamUntouched-100426 -> postLeftoversRGSeamUntouched-100526, the tag cut ON this re-anchor commit. CENSUS,
// MEASURED WITH THIS GATE'S OWN COMMAND (git diff --stat postMappingProvenancePGSeamUntouched-100426 -- <the 7 seam files>) at d84bd9a:
// exactly ONE of the seven, lane R d39755c (FINDING 5-A of 2026-09-01, the fidelity BuildAttestation):
//   apps/graph-builder/lib/build.js                          | 85  runCedsFidelityGate calls back ('', row) (notRun | pass |
//                                                                   passWithAllowedLoss); the materialize tail hands the row to
//                                                                   finish and refuses a silent runner; two statics exported
// forger.js, shape-forged-graph.js, replay-engine.js, replay-block.js, replayManager.js and round-trip-stage.js: UNTOUCHED. THE SEAM
// FILE LIST IS UNCHANGED, no exclusion added; the fresh red was observed at d84bd9a (DEVLOG-R). (iii) moves next, on its own commit.
// ═══ RE-ANCHOR, 2026-10-06 (SILVER_ECHO; campaign P0, pre-authorised by WORKORDER-P0-securityFoundations-100626 / NOTES 5) ═══
// postLeftoversRGSeamUntouched-100526 -> postCampaignP0GSeamUntouched-100626, the tag cut ON this re-anchor commit. CENSUS, MEASURED
// WITH THIS GATE'S OWN COMMAND (git diff --stat postLeftoversRGSeamUntouched-100526 -- <the 7 seam files>) at 9d90652: exactly ONE of
// the seven, campaign P0 5b59b19 (W-C-11, store families):
//   apps/graph-builder/lib/build.js                          | 36  resolveEmbeddingCacheFilePath no longer reads the command line:
//                                                                   the orchestrator (actions.js STORE_FAMILY_RESOLUTION_TABLE)
//                                                                   hands down a path or the BOOLEAN false
// forger.js, shape-forged-graph.js, replay-engine.js, replay-block.js, replayManager.js and round-trip-stage.js: UNTOUCHED. THE SEAM
// FILE LIST IS UNCHANGED, no exclusion added; the fresh red is observed at the re-anchor commit (DEVLOG-P0).
// ═══ RE-ANCHOR, 2026-10-06 (CARDINAL_RIVER; campaign P2, pre-authorised by VIOLET_VALLEY 17:42Z — standing rule) ═══
// postCampaignP0GSeamUntouched-100626 -> postCampaignP2GSeamUntouched-100626, the tag cut ON this re-anchor commit. CENSUS, MEASURED
// WITH THIS GATE'S OWN COMMAND (git diff --stat postCampaignP0GSeamUntouched-100626 -- <the 7 seam files>) at 53cc1af: FIVE of the
// seven, every one a campaign P2 entry (replay-time and finish-time changes, the phase's whole subject):
//   apps/graph-builder/lib/build.js                          | 235  W-A-3 frameworkFingerprintListFor; W-A-4 roundTripRowFor; W-A-8
//                                                                   finishReportFilePath; W-A-11 embeddingCoverage runner; W-B-13
//                                                                   RELATION_LABEL from the contract; W-C-8 basedOnManifestRefId;
//                                                                   W-C-21 forgeCensus runner; R1 runReplayFidelityGate (53cc1af)
//   lib/replay/replay-engine.js                              |  87  W-A-1/2 lists kept as lists, integers wrapped, GUARD 5;
//                                                                   W-A-9 no 'replay' default vector index name
//   apps/graph-builder/apps/replay-manager/replayManager.js  |  21  W-A-3 engineVersionsFor; W-A-7 finishTimeRowCount
//   apps/graph-builder/lib/round-trip-stage.js               |  17  W-C-14 the normative verdict list type-checked at the stage
//   apps/graph-builder/apps/forger/forger.js                 |   3  W-C-21 forgeStats
// shape-forged-graph.js and replay-block.js: UNTOUCHED. THE SEAM FILE LIST IS UNCHANGED, no exclusion added; the fresh red is
// observed at the re-anchor commit by this gate's own twin (DEVLOG-P2).
// ═══ RE-ANCHOR, 2026-10-06 (CARDINAL_RIVER; campaign P2, second; pre-authorised) ═══ postCampaignP2GSeamUntouched-100626 ->
// postCampaignP2GSeamUntouchedB-100626, tag cut ON this commit. CENSUS (git diff --stat postCampaignP2GSeamUntouched-100626 -- <the 7
// seam files>) at fdc4167: exactly ONE, apps/graph-builder/lib/build.js 11 — the P2 self-audit fix (roundTripRowFor refuses an
// unmeasured ran standard instead of reading its totals as 0). Seam file list unchanged; fresh red observed (DEVLOG-P2).
// ═══ RE-ANCHOR, 2026-10-06 (CARDINAL_RIVER; campaign P2, third; pre-authorised) ═══ postCampaignP2GSeamUntouchedB-100626 ->
// postCampaignP2GSeamUntouchedC-100626, tag cut ON this commit. CENSUS at 4ca1c75: exactly ONE, lib/replay/replay-engine.js 6 — the
// fleet finding b2d390d (pgToStored passes non-integer values by reference; mapping every array had doubled replay's heap).
// ═══ RE-ANCHOR, 2026-10-06 (CARDINAL_HORIZON; campaign P3, G-SEAM-UNTOUCHED; pre-authorised by the P3 work order) ═══ postCampaignP2GSeamUntouchedC-100626 ->
// postCampaignP3GSeamUntouched-100626, tag cut ON this commit. CENSUS at HEAD before the move (git diff --shortstat postCampaignP2GSeamUntouchedC-100626 over this gate's own
// paths): 5 files changed, 173 insertions(+), 68 deletions(-); 5 file(s) — the P3 entries W-B-1..14, W-C-1..17, ruling B (DEVLOG-P3). Path list
// byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-07 (GOLDEN_ECHO; campaign P4b, G-SEAM-UNTOUCHED; pre-authorised by the P4 work order) ═══ postCampaignP3GSeamUntouched-100626 ->
// postCampaignP4bGSeamUntouched-100726, tag cut ON this commit. CENSUS at HEAD before the move: 3 files, 29+/16- — replayManager.js (X5 NEO4J_CONTAINER_SECURITY_ENV_LIST), build.js (G17 comment), replay-engine.js (W-C-18
// comment). Path list byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-07 (BRONZE_SIGNAL; G21 omission declaration; pre-authorised by WORKORDER-G21) ═══ G-SEAM-UNTOUCHED postCampaignP4bGSeamUntouched-100726
// -> postCampaignG21GSeamUntouched-100726, tag cut ON this commit. CENSUS at c049bc8 over the 7 seam files: 2 files, 17+/4- —
// apps/graph-builder/lib/build.js 12 (roundTripRowFor) and apps/graph-builder/lib/round-trip-stage.js 9 (the summary row).
// ═══ RE-ANCHOR, 2026-10-08 (PRISM_CASCADE; forgeClean lane CLEAN; pre-authorised) ═══ G-SEAM-UNTOUCHED postCampaignG21GSeamUntouched-100726 ->
// postForgeCleanGSeamUntouched-100826, tag cut ON this commit. CENSUS at 33ef74e over the 7 seam files: 2 files, 253+/17- —
// replay-manager/replayManager.js 261 (the port allocation lock, the post-run and liveness checks, rm -f -v, the scratch registry, the
// exit watchdog and the retain verb: VIOLET_VALLEY / TQ rulings 2026-10-08) and lib/build.js 9 (the deliverable is retained).
// SEAM_FILE_LIST byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-08 (ONYX_SUMMIT; forgeClean lane REFORGE; pre-authorised by WORKORDER-REFORGE) ═══ G-SEAM-UNTOUCHED
// postCampaignG21GSeamUntouched-100726 -> postForgeCleanReforgeGSeamUntouched-100826, tag cut ON this commit. CENSUS at d6fecdce over the 7
// seam files: ONE file, apps/graph-builder/lib/build.js 73+/3- (--judgeCacheOnly; REFORGE fix 2, the roundTrip detail's relative summary path).
// ═══ RE-ANCHOR AT THE MERGE, 2026-10-08 (PRISM_CASCADE; forgeClean R4 merge of lanes CLEAN d2aa1ab8 and REFORGE 89b25f55; pre-authorised by
// WORKORDER-R4) ═══ G-SEAM-UNTOUCHED: both lanes' anchors above -> postForgeCleanMergeGSeamUntouched-100826, tag cut ON the merge commit. CENSUS: the union of the two lanes'
// censuses above, and nothing else (the merge resolved only these anchor conflicts). Path list byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-09 (PRISM_SHARD; forgeClean lane FIX; pre-authorised by the work order) ═══ G-SEAM-UNTOUCHED
// postForgeCleanMergeGSeamUntouched-100826 -> postFixReplayStampExit64GSeamUntouched-100926, tag cut ON this commit. CENSUS over the 7
// seam files: 2 files, replayManager.js and replay-engine.js — lane FIX's own commits 12abd25a..d037e35e on fix/replayStampExit64 from main 2fbbca10: replayManager.js (hex scratch credential, logs read before dispose, restore conservation), replay-engine.js (loaded summary from replay), interfaces.js (restore conservation declared), graph-contract.js (DME_TEXT_FIELD_RULE, StandardDefinition.descriptionSource), vocabulary.js (STANDARD_ROOT descriptionSource), forgeDeclarationContract.js + rootNode.js (descriptionSource), standard-definition-finisher.js, the forge declarations, and their tests and re-pinned literals.
// ═══ RE-ANCHOR, 2026-10-10 (COPPER_NEXUS; forgeClean lane BM25; pre-authorised by the work order) ═══ G-SEAM-UNTOUCHED
// postFixReplayStampExit64GSeamUntouched-100926 -> postBm25FulltextGSeamUntouched-101026, tag cut ON this commit. CENSUS over the 7
// seam files: 2 files — replay-engine.js (phase 3: the fulltext index beside the vector indexes) and replayManager.js (X5 allow-list:
// seven named apoc.text functions), lane BM25's own commits e54693bb, fca4246e on bm25/fulltextHybrid from main 658b8477.
// ═══ RE-ANCHOR, 2026-10-12 (RADIANT_HORIZON; cedsRichness lane DES; pre-authorised by the work order) ═══ G-SEAM-UNTOUCHED
// postBm25FulltextGSeamUntouched-101026 -> postDesLayersGSeamUntouched-101226, tag cut ON this commit. CENSUS over the 7 seam files:
// 3 files — forger.js (forgeLayersOf: each recipe-named layer produced over the shaped base), build.js (Phase A2: the layer block minted
// in the base's working graph; standardCount counts standards, not layers), replay-engine.js (harvest edgeEndpointRule 'eitherSelected',
// layer blockName); replayManager.js (passes the rule) — main's documentation-only commit 3e4cd28a (bridge spec READMEs) and lane DES's own commit a3f6c081 on cedsRichness/desLayers from main 3e4cd28a.
// ═══ RE-ANCHOR (2), 2026-10-12 (RADIANT_HORIZON; cedsRichness lane DES; pre-authorised) ═══ G-SEAM-UNTOUCHED postDesLayersGSeamUntouched-101226 ->
// postDesLayersAuditGSeamUntouched-101226, tag cut ON this commit. CENSUS over the 7 seam files: build.js only (two reads of
// layerReportList without '|| []') — lane DES's own commits 0f9713b8 (lib/layer-framework/layerRoundTrip.js: a layer verdict records the endpoint it read;
// certificate-enrichment.js: a layer token names its layer block) and 4681cf0b (self-audit: interfaces.js ForgeReport and the forger
// resultKeys declare layerReportList; build.js reads it without a silent '|| []'; forger doubles in test-build.js and test-replay.js).
// ═══ RE-ANCHOR, 2026-10-21 (INDIGO_LOOM; ctdlHub-101926 P5 two hubs in one build; ruled by SCARLET_ARROW) ═══ G-SEAM-UNTOUCHED
// postDesLayersAuditGSeamUntouched-101226 -> postCtdlP5GSeamUntouched-102026, tag cut ON this commit. CENSUS, MEASURED WITH THIS GATE'S
// OWN COMMAND (git diff --stat postDesLayersAuditGSeamUntouched-101226 -- <the 7 seam files>) at 1904fa96: exactly ONE of the seven,
// ctdlHub P5 c0a4200d:
//   apps/graph-builder/lib/build.js                          |  8  hubStandardName composed from resolveBundle({ standard: bridge.hub })
//                                                                   .standardName, refused by name when unresolvable, so each bridge reads
//                                                                   only its own hub's cards in a multi-hub graph
// forger.js, shape-forged-graph.js, replay-engine.js, replay-block.js, replayManager.js and round-trip-stage.js: UNTOUCHED. THE SEAM
// FILE LIST IS UNCHANGED, no exclusion added; the red was observed at 1904fa96 in the full suite (DEVLOG-P5 checkpoint 5).
// ═══ RE-ANCHOR, 2026-10-21 (VELVET_CHORUS; spend ledger lane R1, after R0 merged to main; GO SCARLET_ARROW) ═══ G-SEAM-UNTOUCHED
// postHubNeutralR0GSeamUntouched-102126 -> postSpendLedgerR1OnMainGSeamUntouched-102126, tag cut ON this commit. CENSUS, measured with this
// gate's own command from R0's tag: exactly TWO of the seven, both R1's own:
//   apps/graph-builder/apps/forger/forger.js   5/1   the embedder's spend records ride the forge report (and beside a failed forge's error)
//   apps/graph-builder/lib/build.js          133/3   the spend ledger: pricing + lifetime path resolved before any spend, the judge metered,
//                                                    spend gathered from forges and mapping bridges, every exit after the run dir writes it
// The other five UNTOUCHED; the seam file list unchanged. Forge OUTPUT proven byte-identical to main for all 18 base subjects of the
// recipes of record (the lane folder's evidence/R1/forgeOutputEquality).
// ═══ RE-ANCHOR, 2026-10-21 (VELVET_CHORUS; R5 shared forge and build surfaces, on main with R2 380dc986) ═══ G-SEAM-UNTOUCHED
// postSpendLedgerR1OnMainGSeamUntouched-102126 -> postSharedSurfacesR5OnR2GSeamUntouched-102126, tag cut ON this commit. CENSUS, measured with this
// gate's own command from R1's tag: exactly TWO of the seven, both R5's own:
//   apps/graph-builder/apps/forger/forger.js  91/4    the bundle-declared collectors (hub anchor prefixes, hub edge definitions) and the
//                                                     resolveBundle fields fidelityGateModulePath / edgeDefinitionDeclarationPath / roundTripVerbModulePath
//   apps/graph-builder/lib/build.js           56/112  runDeclaredFidelityGate replaces the hub-named gate (its body moved into the hub's bundle);
//                                                     the hub fold's reports named for their hub; comments
// The other five UNTOUCHED; the seam file list unchanged. Forge OUTPUT proven byte-identical to main for the 18 base subjects of the
// recipes of record and the old SIF forge (the lane folder's evidence/R5/forgeOutputEquality).
// ═══ RE-ANCHOR, 2026-10-22 (CRYSTAL_RIVER; R7 sweep, wording only; mandate of BRONZE_CROWN's R7 brief) ═══ G-SEAM-UNTOUCHED
// postSharedSurfacesR5OnR2GSeamUntouched-102126 -> postHubNeutralR7SweepGSeamUntouched-102226, tag cut ON this commit. CENSUS over the seam
// file list (numstat from the R5 tag; R7's only, commit 8ec5c662): apps/graph-builder/lib/build.js 1/1 (REPLAY_FIDELITY_DETAIL says
// "standard", not "CEDS": the -replay BuildAttestation row's text, graph-only). The other six UNTOUCHED.
// ═══ RE-ANCHOR, 2026-10-22 (INDIGO_COMPASS; zeroBacklog lane D, D0 the graph-contract commit c15baaca; ruled by BRONZE_CROWN) ═══ G-SEAM-UNTOUCHED
// postHubNeutralR7SweepGSeamUntouched-102226 -> postZeroBacklogD0GSeamUntouched-102226, tag cut ON this commit. CENSUS over the seam file
// list (numstat from the R7 tag): apps/graph-builder/apps/replay-manager/replayManager.js 19/2 (resolveSettings reads and refuses
// [replay-manager] structuralVersion; finish hands it to the passport writer). The other six UNTOUCHED.
// ═══ RE-ANCHOR, 2026-10-22 (INDIGO_COMPASS; zeroBacklog lane D, D3-6 the old SIF forge retired 2b4580bb; ruled by BRONZE_CROWN) ═══ G-SEAM-UNTOUCHED
// postZeroBacklogD0GSeamUntouched-102226 -> postZeroBacklogD3GSeamUntouched-102226, tag cut ON this commit. CENSUS over the seam file
// list (numstat from the D0 tag): apps/graph-builder/apps/forger/forger.js 3/40 (hubAnchorPrefixByHubTokenFor, the descriptor's
// anchorPrefixDeclarationPath and the factory's hubAnchorPrefixByHubToken dep removed with the kit's hubAnchorValue). The other six UNTOUCHED.
// ═══ RE-ANCHOR, 2026-10-23 (SILENT_TRAIL; zeroBacklog lane B, on main 768a9477; ruled by BRONZE_CROWN: a lane re-anchors its own seam move) ═══
// G-SEAM-UNTOUCHED seamDiffEmpty postZeroBacklogD3GSeamUntouched-102226 -> postZbB3GSeamUntouched-102226. CENSUS over the 7 seam files: build.js 46/2 (B3: the --rebridge
// <source>:<hub> pair token and its refusal). Other six untouched.
// ═══ RE-ANCHOR, 2026-10-25 (VELVET_RIDGE; build-store economy EC1, WORKORDER-buildStoreEconomy-102526 mandate: a lane re-anchors a seam
// move purely its own) ═══ postZbB3GSeamUntouched-102226 -> postEcGSeamUntouched-102526, tag cut ON this commit. Observed RED first by the
// full suite at ec/economy 758006b9 (8/13). CENSUS over the 7 seam files: apps/graph-builder/apps/replay-manager/replayManager.js 66/4
// (EC1: the exit watchdog launched reparented and immune to TERM/INT/HUP; scratch volumes mounted anonymous but labelled
// educoreForge.scratchGraph; create sweeps dangling labelled volumes first). Other six untouched; seam file list unchanged.
// ═══ RE-ANCHOR, 2026-11-22 (SINCERE_STATUETTE; deep review 2026-11-21 fix merges, granted by TQ: "merge all the way to a single, tested main") ═══
// postEcGSeamUntouched-102526 -> postDeepReviewGSeamUntouched-112226, tag cut ON this commit. Observed RED first by the full suite on
// fix/operatorInput f4bfd079 (8/13) and on main a6280299. CENSUS over the 7 seam files: apps/graph-builder/lib/build.js 92/29 ONLY (Build 2: the
// operator-input check at graphBuilder's entry; Build 13, F-37: buildLogsDirPath and the judge provider config paths become required settings).
// Other six untouched; seam file list unchanged.
// ═══ RE-ANCHOR, 2026-11-30 (STAID_HYACINTH; guardFixes merges F-1, F-3, F-10, F-45, granted by TQ 2026-11-30, Q10) ═══ 
// postDeepReviewGSeamUntouched-112226 -> postGuardFixesGSeamUntouched-113026, tag cut ON this commit. Observed RED first by the full suite on
// guardFixes/integration b365cb27 (8/13). CENSUS over the 7 seam files: apps/graph-builder/lib/build.js 114/3 (Builds 1 and 22) and
// apps/graph-builder/lib/round-trip-stage.js 9/0 (Build 1, T4 new 7: the stage summary carries statement counts). Other five untouched; seam
// file list unchanged.
// ═══ RE-ANCHOR, 2026-12-01 (STAID_HYACINTH; guardFixes merges F-4 and F-9, granted by TQ 2026-12-01, Q11) ═══ 
// postGuardFixesGSeamUntouched-113026 -> postGuardFixes2GSeamUntouched-120126, tag cut ON this commit. Observed RED first on
// guardFixes/integration2 07704898 (8/13). CENSUS over the 7 seam files: apps/graph-builder/lib/build.js 74/1 ONLY (Build 3, F-4). Other six
// untouched; seam file list unchanged.
// ═══ RE-ANCHOR, 2026-12-12 (VIVACIOUS_TASSEL; educoreOntologyForge Phase 6 joint re-anchor of Phases 4 and 5, granted by JOCULAR_EASEL via NIMBLE_MANTEL 2026-12-12) ═══
// postGuardFixes2GSeamUntouched-120126 -> postOntP5EducoredmeontologyGSeamUntouched-121226, tag cut ON this commit. Observed RED first on the campaign
// head bb0f8391 (8/13; dataStores/educoreOntologyForge_121126/p6/reanchor/before-test-gSeamUntouched.txt). CENSUS over the 7 seam files:
// apps/graph-builder/lib/build.js 8/0 ONLY (Phase 4 step 4, 7dd79e29: the ontology-first judge before save). Other six untouched; seam file list unchanged.
const PRE_MIGRATION_REF = 'postOntP5EducoredmeontologyGSeamUntouched-121226'; // re-anchored by VIVACIOUS_TASSEL (educoreOntologyForge Phase 6; census in the block above); the tag is cut ON this commit
const SEAM_FILE_LIST = Object.freeze([
	'apps/graph-builder/apps/forger/forger.js',
	'apps/graph-builder/lib/build.js',
	'apps/graph-builder/apps/forger/lib/shape-forged-graph.js',
	'lib/replay/replay-engine.js',
	'lib/replay/replay-block.js',
	'apps/graph-builder/apps/replay-manager/replayManager.js',
	// apps/graph-builder/interfaces.js — REMOVED from this list 2026-08-16 (RULING SABLE_RIVER 17:10, B2 order): the Bridge
	// Framework's B2 interfaces commit (a NAMED exception, RULING BF10 / BR-140) changed exactly the two bridge declaration
	// blocks (bridgeMaker.run resultKeys; BRIDGE_MODULE_SHAPE retired), call contract byte-identical. That conjunct is now
	// OWNED by lib/bridge-framework/test/test-bgNosub.js (family BG-SEAM-UNTOUCHED, conjunct (i)), which asserts interfaces.js against
	// preBridgeFramework-081626 modulo those two blocks; keeping it here would make the forge gate red on an authorized change.
	'apps/graph-builder/lib/round-trip-stage.js', // extended: the stage that invokes every validator (harness seam)
]);

// the git top level is ABOVE the tree root (system/code); the tree lives under a prefix inside it
const GIT_PREFIX = String(spawnSync('git', ['rev-parse', '--show-prefix'], { cwd: TREE_ROOT, encoding: 'utf8' }).stdout || '').trim();
const treeRootInside = (workTreeTopLevel) => (workTreeTopLevel === TREE_ROOT ? TREE_ROOT : path.join(workTreeTopLevel, GIT_PREFIX));

const gitDiffStat = ({ workTreePath }) => spawnSync('git', ['diff', '--stat', PRE_MIGRATION_REF, '--'].concat(SEAM_FILE_LIST), { cwd: workTreePath, encoding: 'utf8' });

const conjunctList = [
	{
		conjunctId: 'seamDiffEmpty',
		title: `git diff --stat ${PRE_MIGRATION_REF.slice(0, 7)} -- <${SEAM_FILE_LIST.length} seam files> is EMPTY (every seam file present, none changed)`,
		twinNameList: ['touchCommentInForgerInScratchWorktree'],
		evaluate: (scenario, callback) => {
			const workTreePath = scenario.workTreePath ? treeRootInside(scenario.workTreePath) : TREE_ROOT;
			const missing = SEAM_FILE_LIST.find((oneRelative) => !fs.existsSync(path.join(workTreePath, oneRelative)));
			if (missing) {
				callback('', { pass: false, detail: `seam file missing on disk: ${missing}` });
				return;
			}
			const run = gitDiffStat({ workTreePath });
			if (run.status !== 0) {
				callback('', { pass: false, detail: `git diff failed: ${run.stderr}` });
				return;
			}
			const statText = String(run.stdout || '').trim();
			callback('', { pass: statText === '', detail: statText === '' ? 'empty diff — the seam is untouched' : `NON-EMPTY diff:\n${statText}` });
		},
	},
];

let scratchWorkTreePath = null;
scenarioTwin({
	registry: twinRegistry, gateId: GATE_ID, conjunctId: 'seamDiffEmpty', twinName: 'touchCommentInForgerInScratchWorktree', leverKind: 'productionMutation',
	mutate: (scenario) => {
		if (!scratchWorkTreePath) {
			scratchWorkTreePath = fs.mkdtempSync(path.join(os.tmpdir(), 'seamWorktree-'));
			fs.rmdirSync(scratchWorkTreePath);
			const add = spawnSync('git', ['worktree', 'add', '--detach', scratchWorkTreePath, 'HEAD'], { cwd: TREE_ROOT, encoding: 'utf8' });
			if (add.status !== 0) {
				throw new Error(`git worktree add failed: ${add.stderr}`);
			}
			fs.appendFileSync(path.join(treeRootInside(scratchWorkTreePath), 'apps/graph-builder/apps/forger/forger.js'), '\n// touched by the G-SEAM-UNTOUCHED twin\n');
		}
		scenario.workTreePath = scratchWorkTreePath;
	},
});
const removeScratchWorkTree = () => {
	if (scratchWorkTreePath) {
		spawnSync('git', ['worktree', 'remove', '--force', scratchWorkTreePath], { cwd: TREE_ROOT, encoding: 'utf8' });
		scratchWorkTreePath = null;
	}
};
process.on('exit', removeScratchWorkTree);

const gateDeclarationList = [{ gateId: GATE_ID, title: 'the seam, untouched (an instrument)', conjunctList }];
runGateFamily({ harness, familyName: GATE_ID, gateDeclarationList, twinRegistry, makeSubject: toyScenario.makeScenario, cloneSubject: (scenario) => ({ ...toyScenario.cloneScenario(scenario), workTreePath: scenario.workTreePath }), expectedConjunctCount: 1, expectedTwinCount: 1 }, () => { removeScratchWorkTree(); harness.report(); });
