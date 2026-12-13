// test-bridgeAcceptancePesc.js — the PESC bridge plugins' acceptance gates.
// LUNAR_PRISM (P1), supervisor SABLE_RIVER. BRIEF-P1-pescPlugin.md; PLAN-pescDerivedBridge-v1.md;
// RULINGS P1-R2 (two plugins, one seam), P1-R5, P1-R6, P1-R8, P1-R9.
//
// WHAT THIS PHASE HAS TO PROVE, and it is a sharper claim than B4's. B3 proved matchBasis `crosswalk`,
// B4 proved `standard`, D1-D4 proved `derived` — three MATCH BASES through one unchanged seam. PESC
// adds a fourth and fifth plugin and, with the option-set sibling, proves THE SEAM IS NOT TIED TO ONE
// SUBJECT SHAPE EITHER: two different subject LABELS, PescElementDecl and PescNamedDefinition, with
// ZERO framework change.
//
// SECTION 1 — BG-PLUGIN-PESC. Both REAL declarations under the REAL validator, both discovered by the
// REAL registry built by discovery over forges/. Five twins drive DISTINCT refusals through that same
// validator, because an ACCEPTED from a validator nobody has seen refuse is not evidence.
//
// SECTION 2 — BG-COMPOSE-PESC. The framework diff from this phase's baseline is EMPTY, MODIFIED AND
// UNTRACKED, and the IDENTICAL command over a range where the framework really did move is NON-EMPTY.
// A diff gate that reports EMPTY is indistinguishable from one whose path list is misspelled, whose
// command failed, or whose parser never sees a line — all of those report EMPTY too, greenly, forever.
// The twin turns the silence into a measurement.
//
// SECTION 3 — BG-SEAT-PESC, AND IT EXISTS BECAUSE OF A FRAMEWORK DEFECT I FOUND AND MAY NOT FIX.
// ⚠️ graphSeamRules.js `allowListRefusal` is written, correctly reasoned in its own comment, exported,
// and NEVER CALLED — three references in the whole repository, all inside its own file, and every
// consumer requires the module whole so a call could only appear as that literal string. Its sibling
// `allowListedRecordFor` is dead the same way. The only live path, `allowListedPropertiesFor`, SILENTLY
// OMITS a name no node carries. CONSEQUENCE: a renderingAllowList naming a property that does not exist
// renders NOTHING, forever, with every gate green — which is exactly what would have happened to this
// order's MANDATORY evidence seat had it been declared before the forge stamped it.
// THIS SECTION CLOSES THAT HAZARD FOR THESE TWO PLUGINS. IT DOES NOT FIX THE FRAMEWORK AND MUST NEVER
// BE DESCRIBED AS THOUGH IT DOES. The defect is recorded on the docket under RULING P1-R9.
//
// Run: node apps/graph-builder/test/test-bridgeAcceptancePesc.js   (</dev/null in the fleet)

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const helpText = () => `
NAME
     ${moduleName} -- the PESC bridge plugins' acceptance gates (BG-PLUGIN-PESC, BG-COMPOSE-PESC, BG-SEAT-PESC)

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

DESCRIPTION
     SECTION 1 BG-PLUGIN-PESC: both REAL declarations through the REAL contract validator and the REAL
     plugin registry, with five twins driving DISTINCT refusals through the same validator.
     SECTION 2 BG-COMPOSE-PESC: the framework diff from this phase's baseline is EMPTY (modified AND
     untracked), with the identical command over a moved range asserted NON-EMPTY.
     SECTION 3 BG-SEAT-PESC: every declared SUBJECT allow-list name is populated on at least one node
     the forge actually emits, and the rendering seat is stamped where it should be and nowhere else.
     Section 3 runs the REAL forge IN MEMORY (skipEmbedding) -- no Docker, no embedder, no store, no spend.

     Every assertion count in this file is a LITERAL. A declared assertion that does not run is emitted
     as an UNMEASURED FAILURE rather than silently shrinking the green.
`;

require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const harnessRaw = require('../../../test/testLib/harness')(moduleName);

// EXPECTED_ASSERTION_COUNT is a LITERAL frozen at this call site, never computed from a list the suite
// also derives — a guard that shrinks in lockstep with the thing it guards is no guard.
// 14 (SECTION 1 BG-PLUGIN-PESC: 9 conjuncts + 5 twins)
// + 6 (SECTION 2 BG-COMPOSE-PESC: 2 conjuncts + 4 twins)
// + 6 (SECTION 3 BG-SEAT-PESC: 5 conjuncts + 1 twin)
// = 26.
const EXPECTED_ASSERTION_COUNT = 26;
const ledger = { count: 0 };
const harness = {
	section: harnessRaw.section,
	note: harnessRaw.note,
	ok: (label, condition, detail) => {
		ledger.count += 1;
		harnessRaw.ok(label, condition, detail);
	},
	equal: (label, actual, expected) => {
		ledger.count += 1;
		harnessRaw.equal(label, actual, expected);
	},
	report: () => {
		const missing = EXPECTED_ASSERTION_COUNT - ledger.count;
		if (missing > 0) {
			harnessRaw.note(`${missing} of ${EXPECTED_ASSERTION_COUNT} declared assertions did not run — each is UNMEASURED and fails by name (RULING BR3-6)`);
		}
		for (let oneIndex = 0; oneIndex < missing; oneIndex += 1) {
			harnessRaw.ok(
				`UNMEASURED — declared assertion ${ledger.count + oneIndex + 1} of ${EXPECTED_ASSERTION_COUNT} did not run (an artifact or a precondition was absent; see the notes above)`,
				false,
				'a conjunct that cannot run is a failure by name, never a smaller green',
			);
		}
		if (missing < 0) {
			harnessRaw.ok(`the ledger ran ${ledger.count} assertions but EXPECTED_ASSERTION_COUNT declares ${EXPECTED_ASSERTION_COUNT} — update the declaration with the suite`, false);
		}
		harnessRaw.report();
	},
};

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const treeRoot = path.join(__dirname, '..', '..', '..');
const bundleDirPath = path.join(treeRoot, 'forges', 'pesc260805');
const acceptanceDir = path.join(treeRoot, 'lib', 'bridge-framework', 'test', 'acceptance');

const bridgePluginContractLib = require(path.join(treeRoot, 'lib', 'bridge-framework', 'bridgePluginContract'));
const pluginRegistryLib = require(path.join(treeRoot, 'lib', 'bridge-framework', 'pluginRegistry'));
// ⟪hub-neutral bridge lane R3⟫ the shipped bridges are composed from forges/pesc260805/bridges/pescBridging.js; read them by NAME
const { shippedBridgeEntryFor } = require(path.join(treeRoot, 'lib', 'bridge-framework', 'test', 'testSupport', 'shippedBridge'));

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const expectedCompose = readJson(path.join(acceptanceDir, 'expectedCompose.json'));

// THE TWO PLUGINS, AS DATA. Each row carries the subject LABEL it declares AND the predicate that
// narrows that label to the population the plugin ACTUALLY JUDGES.
//
// ⚠️ THE subjectFilter IS NOT DECORATION AND I LEARNED THAT FROM MY OWN TWIN GOING RED. This section
// first checked allow-list names against EVERY node carrying the label. That is too weak, and the twin
// caught it on the first run: `typeAsWritten` IS populated on PescNamedDefinition — on its DmeClass and
// DmeSupport nodes — and is NOT populated on a single one of the DmeOptionSet nodes the option-set
// plugin actually judges. So a name could be populated somewhere under the label, pass the check, and
// render NOTHING for every real subject.
//
// THAT IS THE SAME SHAPE AS THE DEAD FRAMEWORK GUARD THIS SECTION EXISTS TO REPLACE: a check that
// answers a question adjacent to the one that matters. A gate must be scoped to the population its
// plugin sees, not to the label its plugin names.
const PLUGIN_REGISTRY_ROW_LIST = [
	{
		bridgeName: 'pescCedsDerivedPlugin',
		subjectLabel: 'PescElementDecl',
		subjectFilterDescription: "pescTier 'source' — the judged population is the concept representatives drawn from exactly these",
		subjectFilter: (oneNode) => oneNode.properties.pescTier === 'source',
	},
	{
		bridgeName: 'pescOptionSetCedsDerivedPlugin',
		subjectLabel: 'PescNamedDefinition',
		subjectFilterDescription: "pescTier 'source' AND role 'DmeOptionSet' AND reachableFromLatestRoot — the label ALSO carries DmeClass and DmeSupport nodes this plugin never judges",
		subjectFilter: (oneNode) => oneNode.properties.pescTier === 'source' && oneNode.properties.role === 'DmeOptionSet' && oneNode.properties.reachableFromLatestRoot === true,
	},
];

// ---------------------------------------------------------------------
// SECTION 1 — BG-PLUGIN-PESC
// ---------------------------------------------------------------------
const refusalTextFor = (candidateDeclaration) => {
	const verdict = bridgePluginContractLib.validateBridgeDeclaration({ bridgeDeclaration: candidateDeclaration, bundleDirPath });
	return verdict && verdict.error ? verdict.error.message || String(verdict.error) : '';
};

const runPluginSection = () => {
	harness.section('SECTION 1 — BG-PLUGIN-PESC: both REAL declarations validate, both are DISCOVERED by the REAL registry, and five twins drive distinct refusals through the same validator');

	const digestByBridgeName = {};
	PLUGIN_REGISTRY_ROW_LIST.forEach((oneRow) => {
		const pluginModule = shippedBridgeEntryFor(oneRow.bridgeName);
		const shipped = pluginModule.bridgeDeclaration;
		harness.equal(`BG-PLUGIN-PESC a ${oneRow.bridgeName} — the SHIPPED declaration validates against the REAL contract`, refusalTextFor(shipped), '');

		const hookProblem = bridgePluginContractLib.validateBridgeHooks({ bridgeHooks: pluginModule.bridgeHooks, bridgeDeclaration: shipped });
		harness.ok(
			`BG-PLUGIN-PESC a ${oneRow.bridgeName} — the EMPTY hook object validates (a derived basis FORBIDS both mandatory hooks, so a declaration is the whole file)`,
			!hookProblem || !(hookProblem.error || hookProblem.message),
			hookProblem && (hookProblem.error || hookProblem.message) ? String(hookProblem.error || hookProblem.message) : 'accepted',
		);
		harness.equal(`BG-PLUGIN-PESC a ${oneRow.bridgeName} — standardKey EQUALS the bundle directory (BR-009, pluginRegistry.js:48)`, shipped.standardKey, 'pesc260805');
		digestByBridgeName[oneRow.bridgeName] = crypto.createHash('sha256').update(bridgePluginContractLib.canonicalJsonText(shipped)).digest('hex');
	});

	// The two are DIFFERENT RUNS OVER DIFFERENT POPULATIONS. A scheme that gave them one id would be
	// HIDING that, which is the same reasoning edfiCedsDerivedPlugin records for its own two scopes.
	harness.ok(
		'BG-PLUGIN-PESC b the two sibling declarations have DISTINCT digests — one id for two populations would hide the difference rather than simplify it',
		digestByBridgeName[PLUGIN_REGISTRY_ROW_LIST[0].bridgeName] !== digestByBridgeName[PLUGIN_REGISTRY_ROW_LIST[1].bridgeName],
		`${digestByBridgeName[PLUGIN_REGISTRY_ROW_LIST[0].bridgeName].slice(0, 16)}… vs ${digestByBridgeName[PLUGIN_REGISTRY_ROW_LIST[1].bridgeName].slice(0, 16)}…`,
	);

	// DISCOVERY is a SEPARATE failure from validation: a declaration can be perfect and the file never
	// found, keyed wrong, or bound to the wrong bundle. Nothing else in this suite tests that.
	const built = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: path.join(treeRoot, 'forges') });
	const registry = built && built.registry ? built.registry : built;
	PLUGIN_REGISTRY_ROW_LIST.forEach((oneRow) => {
		const found = pluginRegistryLib.lookupPlugin({ registry, bridgeName: oneRow.bridgeName, standardKey: 'pesc260805' });
		const entry = found && found.entry ? found.entry : found;
		harness.ok(
			`BG-PLUGIN-PESC c ${oneRow.bridgeName} is FOUND by the registry built by discovery over forges/ and bound to bundle pesc260805`,
			Boolean(entry) && !(found && found.error) && entry.standardKey === 'pesc260805',
			found && found.error ? String(found.error.message || found.error) : `standardKey='${entry && entry.standardKey}'`,
		);
	});

	harness.section('    BG-PLUGIN-PESC twins — five DISTINCT refusals through the SAME validator, observed RED');
	const shippedPropertyTier = shippedBridgeEntryFor(PLUGIN_REGISTRY_ROW_LIST[0].bridgeName).bridgeDeclaration;
	const twinList = [
		{
			label: 'RED-OBSERVED an UNKNOWN TOP-LEVEL KEY is refused by name — which is WHY the dedup rule and the understatement record live on disk as data rather than inside the declaration',
			mutate: (oneDeclaration) => ({ ...oneDeclaration, dedupRule: { concepts: 2213 } }),
			expectText: "unknown key 'dedupRule'",
		},
		{
			label: 'RED-OBSERVED a PER-TIER candidateRetrieval key is refused by name — the seam the VALUE TIER would need DOES NOT EXIST, and this is that fact as a running assertion rather than a source reading',
			mutate: (oneDeclaration) => ({ ...oneDeclaration, candidateRetrieval: { ...oneDeclaration.candidateRetrieval, referenceTier: 'value' } }),
			expectText: "unknown key 'referenceTier'",
		},
		{
			label: 'RED-OBSERVED an IDENTIFIER in the subject allow-list is refused by name (the bias audit; TQ named cedsId by name)',
			mutate: (oneDeclaration) => ({ ...oneDeclaration, renderingAllowList: { ...oneDeclaration.renderingAllowList, subject: oneDeclaration.renderingAllowList.subject.concat(['stableId']) } }),
			expectText: 'RENDERING_NEVER_NAME_LIST',
		},
		{
			label: 'RED-OBSERVED a VALUE-DOMAIN predicate is refused by name — SKOS_PREDICATES is a CLOSED five-value set with no term for it, which is why the option-set sibling ships relatedMatch as a RECORDED UNDERSTATEMENT rather than a mislabelled exactMatch',
			mutate: (oneDeclaration) => ({ ...oneDeclaration, predicateByCategory: { ...oneDeclaration.predicateByCategory, strong: 'valueDomainOf' } }),
			expectText: 'SKOS_PREDICATES',
		},
	];
	twinList.forEach((oneTwin) => {
		const refusalText = refusalTextFor(oneTwin.mutate({ ...shippedPropertyTier }));
		harness.ok(oneTwin.label, refusalText !== '' && refusalText.indexOf(oneTwin.expectText) !== -1, refusalText === '' ? 'DID NOT REFUSE — the validator is not reachable on this axis' : refusalText.slice(0, 200));
	});

	const unknownLookup = pluginRegistryLib.lookupPlugin({ registry, bridgeName: 'pescPluginThatDoesNotExist', standardKey: 'pesc260805' });
	const unknownRefusalText = unknownLookup && unknownLookup.error ? String(unknownLookup.error.message || unknownLookup.error) : '';
	harness.ok(
		'RED-OBSERVED an UNKNOWN BRIDGE NAME is refused BY NAME at the registry, listing the registered alternatives — note that `graphBuilder -validate` does NOT catch this (recipe.js:403 resolvability checks FORGE availability, not bridge names), so THIS is the layer that enforces it',
		unknownRefusalText.indexOf('pescPluginThatDoesNotExist') !== -1 && unknownRefusalText.indexOf('REFUSED') !== -1,
		unknownRefusalText === '' ? 'DID NOT REFUSE — plugin existence would be enforced nowhere' : unknownRefusalText.slice(0, 200),
	);
};

// ---------------------------------------------------------------------
// SECTION 2 — BG-COMPOSE-PESC
// ---------------------------------------------------------------------
const gitNumstatOver = (revisionText) => {
	const argList = ['-C', treeRoot, 'diff', '--numstat', revisionText, '--'].concat(expectedCompose.diffedPathList);
	const ran = spawnSync('git', argList, { encoding: 'utf8' });
	return { status: ran.status, text: (ran.stdout || '').trim(), stderr: (ran.stderr || '').trim(), commandText: `git ${argList.join(' ')}` };
};
// git diff NEVER reports an untracked file, so a brand-new file dropped into lib/bridge-framework/
// would leave the numstat gate green forever. Enumerating them separately closes that hole.
const gitUntrackedUnderFrameworkPaths = () => {
	const argList = ['-C', treeRoot, 'ls-files', '--others', '--exclude-standard', '--'].concat(expectedCompose.diffedPathList);
	const ran = spawnSync('git', argList, { encoding: 'utf8' });
	return { status: ran.status, text: (ran.stdout || '').trim(), stderr: (ran.stderr || '').trim(), commandText: `git ${argList.join(' ')}` };
};
const composeVerdictOf = ({ status, text, stderr }, untracked) => {
	if (status !== 0) {
		return { empty: false, reason: `the diff command itself failed (exit ${status}): ${stderr}` };
	}
	if (untracked !== undefined && untracked.status !== 0) {
		return { empty: false, reason: `the untracked-file scan itself failed (exit ${untracked.status}): ${untracked.stderr}` };
	}
	const changedLineList = text.split('\n').filter((oneLine) => oneLine.length > 0);
	const untrackedLineList = untracked === undefined ? [] : untracked.text.split('\n').filter((oneLine) => oneLine.length > 0);
	const reasonList = changedLineList.map((oneLine) => `modified ${oneLine}`).concat(untrackedLineList.map((oneLine) => `UNTRACKED NEW FILE ${oneLine}`));
	return { empty: reasonList.length === 0, reason: reasonList.length ? `${reasonList.length} framework path(s) changed: ${reasonList.join(' | ')}` : '' };
};

// THE BASELINE, and it is INHERITED FROM A RECORDED RULE RATHER THAN INVENTED. B4's own baseline note
// states the principle: "the claim B4 has to prove is that SIF adds nothing to the framework IT IS
// ADDED TO, so the baseline is the framework as it stood when B4 branched." The same holds here.
// MEASURED before choosing it: b77c9df (the SIF CLEAR commit) .. 5360b8e is NOT empty — it carries
// test-bgNosub.js and test-bgP7.js, which are the supervisor's own ruled merge edits at B4 and have
// nothing to do with PESC. So P1's baseline is 5360b8e, the framework as it stood when P1 branched.
//
// ⟪RE-ANCHORED 2026-08-28 UNDER RULING FJ-P0-1⟫ — the BG-SEAM-UNTOUCHED re-anchor (3e9cd1f) lives
// inside this gate's diffedPathList, so the two gates collided — D1 precedent.
//
// THE COLLISION, STATED PLAINLY SO IT IS NOT REDISCOVERED. This gate's diffedPathList covers
// `lib/bridge-framework/` and excludes `lib/bridge-framework/test/acceptance/` — but NOT
// `lib/bridge-framework/test/`. BG-SEAM-UNTOUCHED's own suite, test-bgNosub.js, lives at
// `lib/bridge-framework/test/test-bgNosub.js`, i.e. INSIDE the paths this gate diffs. So the
// ordered re-anchor of THAT gate (BRIEF-SEAM-reanchorBgSeamUntouched.md, RULING P1-R11, commit
// 3e9cd1f) could not be performed WITHOUT turning THIS conjunct red. Neither gate is wrong; they
// overlap.
//
// MEASURED BEFORE THE MOVE WAS PROPOSED, with this gate's OWN command over its OWN declared paths,
// which is what separates "the re-anchor caused it" from "it was already red":
//     5360b8ec..66c5c60  (hub kit role Phase 0 entry)   EMPTY — green
//     5360b8ec..75d5470  (Phase 0 Commit A)             EMPTY — green
//     5360b8ec..working tree, with 3e9cd1f              50 3 lib/bridge-framework/test/test-bgNosub.js — RED
//
// THE ALTERNATIVE WAS REJECTED, AND BY WHOM. Adding `lib/bridge-framework/test/` to diffedPathList
// would have silenced the collision in one line — and WIDENED AN EXCLUSION, blinding this gate to
// every future bridge-framework test change, permanently. The baseline moves; THE EXCLUSION LIST IS
// NOT TOUCHED. That is the difference between "this change was authorised" and "this file stopped
// being protected". Ruled by FROZEN_JOURNEY (FJ-P0-1); the implementer proposed both remedies and
// applied neither until ruled, because narrowing or widening a gate is not the implementer's call.
//
// WHAT THE BASELINE MEANT BEFORE, PRESERVED HERE BECAUSE THE MOVE DOES NOT REPUDIATE IT: 5360b8ec
// was "the framework as it stood when P1 branched", chosen by B4's recorded rule and measured (see
// the note above). That claim was TRUE and this gate proved it through the whole PESC order. The
// new baseline makes the same KIND of claim against a later frame: nothing under the declared paths
// has moved since the hub kit role Phase 0 anchor.
//
// ⚠ THE COMMIT FIRST RULED WAS OFF BY ONE, AND THE CORRECTION IS RECORDED HERE RATHER THAN TIDIED
// AWAY, because the mistake is instructive and a successor re-deriving this baseline can make it
// again. FJ-P0-1 as first issued named 75d5470. Measured with this gate's own command over its own
// declared paths, BEFORE anything was committed:
//     75d5470..HEAD   50 3 lib/bridge-framework/test/test-bgNosub.js   — gate stays RED, 25/26
//     3e9cd1f..HEAD   (empty)                                          — gate GREEN, 26/26
// THE COLLISION-CAUSING EDIT *IS* COMMIT 3e9cd1f, AND 75d5470 IS ITS PARENT — so a baseline at
// 75d5470 sits BEFORE the change it was moved to absorb, and absorbs nothing. It was referred back
// with both measurements rather than silently substituted (which commit anchors a gate is not the
// implementer's call) and rather than applied as ruled and reported red (which would be carrying
// out an instruction known in advance to be self-defeating). FJ-P0-1 was then CORRECTED to 3e9cd1f.
//
// NEW BASELINE, in full: 3e9cd1fe385511d28c922f0da723e81d9ae78c17 — "Re-anchor BG-SEAM-UNTOUCHED to
// postPescReembed-082926", the commit whose edit caused the collision and which this baseline must
// therefore INCLUDE. It carries annotated tag **postBgSeamReanchor-082926**; the constant stays the
// full hash so it cannot drift if a tag is ever moved, and the tag is named here for legibility.
//
// ⚠ THE TWO GATES LEGITIMATELY ANCHOR AT DIFFERENT COMMITS, ONE APART, AND THIS IS THE TRAP TO
// AVOID RE-INTRODUCING:
//     BG-SEAM-UNTOUCHED   -> postPescReembed-082926     at 75d5470  (Phase 0 Commit A)
//     BG-COMPOSE-PESC (a) -> postBgSeamReanchor-082926  at 3e9cd1f  (Phase 0 Commit B)
// BG-SEAM's base must be where its own ruled fixture edit lives; THIS gate's base must be one
// commit later, because BG-SEAM's re-anchor edit is itself inside the paths this gate diffs. There
// is NO single "Phase 0 anchor" that serves both, and anyone who assumes one will put this gate
// back to 25/26.
//
// OLD BASELINE, in full, so the move is legible without the log:
// 5360b8ec219a1e40b0b8398de31315cb9a770d6b.
// ── PHASE 1 RE-ANCHOR, RULING FJ-P1-2 ────────────────────────────────────────────────────────────
// THE TRAP THE BLOCK ABOVE WARNS ABOUT WAS SPRUNG, EXACTLY AS WRITTEN, ONE PHASE LATER — and it is
// recorded here rather than tidied away because the warning was already in this file and did not
// prevent it.
//
// MECHANISM, identical in shape to FJ-P0-1. Phase 1 Commit B (b260ba8, "Re-anchor seamDiffEmpty to
// postCedsForgeMigration-082926") edited lib/bridge-framework/test/test-bgNosub.js by 38/2. That
// path is INSIDE this gate's diffedPathList, which excludes lib/bridge-framework/test/acceptance/
// but NOT lib/bridge-framework/test/. Measured at b260ba8 against the old base:
//     1 framework path(s) changed: modified 38  2  educoreForge/lib/bridge-framework/test/test-bgNosub.js
// so this gate read 25/26 exit 1.
//
// THE GENERAL RULE, now a corollary of the FJ-P1-1 standing rule and inherited by Phases 3 and 4:
// EVERY seamDiffEmpty RE-ANCHOR MUST BE FOLLOWED BY A BG-COMPOSE-PESC (a) RE-ANCHOR. seamDiffEmpty
// lives inside the paths this gate diffs, so moving one always moves the other. TWO COMMITS PER
// FORGE MIGRATION, and the second is not optional.
//
// NEW BASELINE, in full: b260ba8a3ce876d4034ddd885dd51a47472a4de6 — the commit whose edit caused
// the collision and which this baseline must therefore INCLUDE, NOT its parent 2615522. Annotated
// tag **postSeamDiffEmptyReanchorP1-082926**; the constant stays the full hash so it cannot drift
// if a tag is ever moved.
//
// THE THREE ANCHOR POINTS NOW IN PLAY — each gate anchors where its own ruled edits live:
//     seamDiffEmpty        -> postCedsForgeMigration-082926      at 2615522  (Phase 1 Commit A)
//     (iii)                -> postPescReembed-082926             at 75d5470  (Phase 0 Commit A)
//     BG-COMPOSE-PESC (a)  -> postSeamDiffEmptyReanchorP1-082926 at b260ba8  (Phase 1 Commit B)
//
// THE EXCLUSION LIST IS UNTOUCHED. Adding lib/bridge-framework/test/ to it would silence this
// collision in one line and blind the gate to every future bridge-framework test change,
// permanently. The baseline moves; the exclusion list does not. Refused in Phase 0 and refused again.
//
// PREVIOUS BASELINE, in full: 3e9cd1fe385511d28c922f0da723e81d9ae78c17 (FJ-P0-1, as corrected).
// ── SECOND PHASE 1 RE-ANCHOR, RULING FJ-P1-3 ─────────────────────────────────────────────────────
// The pairing above held again, deliberately this time rather than by discovery. Commit E
// (ceff79c, "Re-anchor seamDiffEmpty to postCedsForgeS3-082926") edited
// lib/bridge-framework/test/test-bgNosub.js by 36/3 — inside this gate's diffedPathList — so this
// baseline moves with it. RULED TOGETHER WITH the seamDiffEmpty move rather than after it failed.
//
// WHY THERE WAS A SECOND PAIR AT ALL, recorded because the sequencing is the transferable lesson:
// Commit D (37473dc) applied the independent review's S3 finding AFTER Commit A had already been
// tagged, and D's edit landed inside SEAM_PATH_LIST — a git pathspec's `*` crosses `/`, so
// forges/*/forge*.js matches forges/ceds/lib/forgeCedsContractGraph.js, which neither the ruling
// nor the review expected. PLAN rule for Phases 3 and 4: HOLD THE ANCHOR TAG UNTIL THE REVIEW'S
// CODE FINDINGS ARE IN, and this pair is paid once instead of twice.
//
// NEW BASELINE, in full: ceff79cc973133174cf5f9e0cebc2d5ff3080ce5 — Commit E, whose edit caused this
// collision and which this baseline must therefore INCLUDE, NOT its parent 37473dc. Annotated tag
// **postSeamDiffEmptyReanchorP1b-082926**.
//
// THE FOUR ANCHOR POINTS NOW IN PLAY — each gate anchors where its own ruled edits live:
//     seamDiffEmpty        -> postCedsForgeS3-082926              at 37473dc  (Phase 1 Commit D)
//     (iii)                -> postPescReembed-082926              at 75d5470  (Phase 0 Commit A)
//     BG-COMPOSE-PESC (a)  -> postSeamDiffEmptyReanchorP1b-082926 at ceff79c  (Phase 1 Commit E)
//     (i), (ii)            -> their own, unchanged
//
// THE EXCLUSION LIST IS UNTOUCHED, for the third time. Adding lib/bridge-framework/test/ would
// silence the pairing in one line and blind this gate to every future bridge-framework test change,
// permanently. The baseline moves; the exclusion list does not.
//
// PREVIOUS BASELINE, in full: b260ba8a3ce876d4034ddd885dd51a47472a4de6 (FJ-P1-2).
// PHASE 2a RE-ANCHOR (SILVER_TIDE, 2026-08-29), the FOURTH move of this baseline and the pattern is
// now well understood. New base: f610e2c62e0688e025f28cad64b7b40871771ab1 — "Re-anchor seamDiffEmpty
// to post2aHubDiscovery-082926", tag post2aSeamDiffEmptyReanchor-082926. THE BASELINE GOES AT THE
// COMMIT WHOSE EDIT CAUSED THE COLLISION, NEVER AT ITS PARENT (the FJ-P0-1 off-by-one).
//
// ⚠ TWO CAUSES THIS TIME, NOT ONE, AND THE SECOND IS THE ONE EVERY EARLIER NOTE MISSED:
//   1. f610e2c edits lib/bridge-framework/test/test-bgNosub.js — the familiar cause. (a)'s
//      diffedPathList excludes lib/bridge-framework/test/acceptance/ but NOT test/.
//   2. apps/graph-builder/lib/build.js IS ONE OF (a)'S SIX DIFFED PATHS, and Phase 2a edited it for
//      the I7b refusal. So (a) was ALREADY RED at 9532fa5, BEFORE any re-anchor commit existed.
//
// The standing rule as inherited says "every seamDiffEmpty re-anchor must be followed by an (a)
// re-anchor". That is true and it is only ONE of (a)'s six paths. THE GENERAL FACT: build.js,
// interfaces.js, apps/bridge-maker/ and lib/vocabulary/ each carry the same cost on their own.
// Phase 2c edits lib/vocabulary/ and should plan for an (a) re-anchor from the start.
//
// The Phase 2 builder predicted (a) would stay GREEN at commit A and was WRONG, because the path
// list was read out of a DEVLOG sentence instead of out of the gate's own printed command. Recorded
// here, in the gate, so the next reader takes the list from the six lines below and not from prose.
//
// PREVIOUS BASELINE, in full: ceff79cc973133174cf5f9e0cebc2d5ff3080ce5 (Phase 1 Commit E, FJ-P1-3).
// SECOND PHASE 2a RE-ANCHOR (SILVER_TIDE, 2026-08-29), FIFTH move of this baseline overall.
// f610e2c (2a Commit B) -> 9c58f6028c9318a83eceadcf3d3dd78d62f0417e (2a Commit E, tag
// post2aIiiReanchor-082926) — the commit whose edit caused THIS collision, never its parent.
//
// WHY TWICE IN ONE STEP, stated so it does not read as thrash: Phase 2a made TWO separate ruled
// edits to lib/bridge-framework/test/test-bgNosub.js — Commit B moved seamDiffEmpty's base, Commit E
// moved conjunct (iii)'s — and that file is inside (a)'s diffed paths. Each ruled edit to a watched
// file costs one (a) re-anchor. Two edits, two re-anchors. Tedious by design: the alternative is
// widening (a)'s exclusion list, which is forbidden by name.
//
// PREVIOUS BASELINE, in full: f610e2c62e0688e025f28cad64b7b40871771ab1 (2a Commit B).
// PHASE 2c RE-ANCHOR (SILVER_TIDE, 2026-08-29), SIXTH move of this baseline.
// 9c58f60 (2a Commit E) -> 152034b82a05ed8530f3fc889ce21a58786fa125 (2c's seamDiffEmpty re-anchor,
// tag post2cSeamDiffEmptyReanchor-082926) — the commit whose edit caused the SECOND of two causes,
// and the later of them, so ONE re-anchor covers both. The baseline goes at the causing commit,
// never at its parent.
//
// TWO CAUSES, and the FIRST is the one the earlier notes here would not have predicted:
//   1. lib/vocabulary/vocabulary.js — RULING FJ-P2-3 deleted CEDS_HUB_EDGE_TYPES from it. lib/vocabulary/
//      IS ONE OF THIS GATE'S SIX DIFFED PATHS, so (a) went red at the remediation commit 3eb4855,
//      BEFORE any re-anchor commit existed. This is the general fact recorded at the previous move
//      biting for real: build.js, interfaces.js, apps/bridge-maker/ and lib/vocabulary/ each cost an
//      (a) re-anchor on their own, not only test-bgNosub.js edits.
//   2. 152034b edits lib/bridge-framework/test/test-bgNosub.js — the familiar cause.
//
// PREVIOUS BASELINE, in full: 9c58f6028c9318a83eceadcf3d3dd78d62f0417e (2a Commit E).
// RE-ANCHOR, hub-kit-role Phase 3, standing corollary to FJ-P1-1. (a)'s baseline moves from
// 152034b (Phase 2c's seamDiffEmpty re-anchor) to e6fa1c0, Phase 3's (iii) re-anchor commit.
//
// WHY. (a) diffs SIX declared paths, one of which is lib/bridge-framework/ with ONLY
// test/acceptance/ excluded — so lib/bridge-framework/test/test-bgNosub.js is INSIDE it. Phase 3's
// chain edited that file TWICE (seamDiffEmpty's re-anchor, then (iii)'s), 45/6 measured, and (a)
// went red behind them. This is the ruled remedy and it is tedious BY DESIGN: never widen (a)'s
// exclusion list to escape it.
//
// ⚠ AND THE MIGRATION COMMIT ITSELF DID NOT TRIP (a) — MEASURED, NOT ASSUMED. forges/ is NOT among
// (a)'s six paths, so the SIF migration was invisible to this gate; (a) reddened ONLY once the
// re-anchor commits touched test-bgNosub.js. That was predicted in writing before the first commit
// and confirmed by running (a)'s own command at the tagged migration commit, where it returned EMPTY.
//
// THE BASELINE MOVES; THE SIX PATHS DO NOT. diffedPathList in
// test/acceptance/expectedCompose.json is untouched by this commit.
//
// AND THE CHAIN TERMINATES HERE: this commit edits ONLY this file, which is in NEITHER (a)'s six
// paths NOR SEAM_PATH_LIST, so nothing re-trips. Phase 3 pays FOUR commits (migration, seamDiffEmpty,
// (iii), (a)) rather than Phase 2's three, because the ruled S2 framework edit added
// lib/forge-framework/ to the diff and that is (iii)'s watched path.
// ⚠ MOVED 2026-08-29 by TWILIGHT_GATE (Phase 4), the FOURTH commit of the chain and the one the
// corollary predicts. (a) diffs SIX declared paths including lib/bridge-framework/ with ONLY
// test/acceptance/ excluded — so test-bgNosub.js, which lives in lib/bridge-framework/test/, is
// INSIDE (a)'s watched set, and the two re-anchor commits that had to edit it (seamDiffEmpty, then
// (iii)) necessarily reddened this gate: 15 insertions / 2 deletions, measured with (a)'s own
// command before the move.
// THE MIGRATION COMMIT ITSELF WAS INVISIBLE TO (a) — forges/ and lib/forge-framework/ are NOT among
// the six paths — which is why this is the fourth commit and not the second, and which was
// predicted in writing before the first commit and then measured rather than assumed.
// NEVER WIDEN (a)'s EXCLUSION LIST TO ESCAPE THIS. Moving the baseline is the ruled remedy and it
// is tedious by design.
// ⚠ MOVED 2026-08-29 by WILD_SHARD (Phase 7, RULING FJ-P7-3 as amended). THE BASELINE MOVES; THE PATH
// LIST DOES NOT — expectedCompose.diffedPathList is byte-identical across this commit.
//
// WHY THIS (a) IS OWED A RE-ANCHOR WHEN BG-COMPOSE-SIF'S (a) IS NOT, WHICH IS NOT A DISTINCTION THE
// CAMPAIGN'S PROSE DRAWS. The two conjuncts are in DIFFERENT FORMS. Sif's takes
// gitNumstatOver(baselineCommit..sifPluginAcceptedCommit) — a FROZEN HISTORICAL RANGE, plus a live
// untracked scan — so committing Phase 7 emptied the scan and Sif's (a) went 94/95 -> 95/95 on its own.
// THIS one takes gitNumstatOver(P1_BASELINE_COMMIT): the SINGLE-COMMIT WORKING-TREE form, with no
// accepted range at all, so every framework edit stays visible to it forever. Measured with this
// conjunct's own command before the move: NINE files, 868 insertions, across bridge-maker, interfaces,
// build.js, bridge-framework, bridgePluginContract, test-bgNosub and lib/vocabulary.
//
// Phase 7's framework work sits in 7caa671 and its re-anchor chain in 00d2436 / 8ae2330 / ef0fa96; the
// (iii) re-anchor edits lib/bridge-framework/test/test-bgNosub.js, which is INSIDE these paths, so the
// base is the CHAIN HEAD (tag post7ChainHead-082926) rather than the phase commit. apps/graph-builder/test/
// is OUTSIDE the diffed paths — measured — so moving this constant cannot cascade into another re-anchor.
//
// ═══ RE-ANCHOR, 2026-09-01 (GRANITE_ECHO), graphSelfDoc campaign close ═══
// ef0fa96 -> postGraphSelfDoc-090126 (4b122b0). graphSelfDoc moved THREE of the six declared paths —
// apps/graph-builder/lib/build.js (the finish call at materialize's tail), interfaces.js (the
// ReplayManagerComponent contract gained the verb) and lib/vocabulary/ (the self-doc terms) — and
// versionFromStamp moved build.js before that. (a) asserts the framework did NOT move while plugins
// were added; against a base that predates authorised framework work it cannot say that any more.
// The SIX DECLARED PATHS ARE UNCHANGED: the baseline moves, the scope never widens.
// THE BASE IS THE CHAIN HEAD, NOT postGraphSelfDoc-090126, for the same reason Phase 7's was: the
// seam re-anchor edits lib/bridge-framework/test/test-bgNosub.js, which is INSIDE these six paths,
// so pointing here at the campaign tag would leave this conjunct red on the re-anchor's own commit.
// apps/graph-builder/test/ remains OUTSIDE the diffed paths — measured — so moving THIS constant
// cannot cascade into another re-anchor.
// RE-ANCHOR 2026-09-02 (GRANITE_ECHO): postSeamReanchorChainHead-090126 -> postBacklogSeamReanchor-090226
// (c43e900). Same collision as before and for the same reason: the stand-down backlog's seam
// re-anchor edits lib/bridge-framework/test/test-bgNosub.js, which is INSIDE these six paths, so
// pointing here at anything earlier leaves (a) red on the very commit that fixed the other gates.
// The base is therefore the CHAIN HEAD. The SIX DECLARED PATHS ARE UNCHANGED — the baseline moves,
// the scope never widens — and apps/graph-builder/test/ remains OUTSIDE them (measured), so moving
// THIS constant cannot cascade into a further re-anchor.
// RE-ANCHOR 2026-09-02 (TWILIGHT_ARROW), SIF via-conservation order — the standing rule above
// applied again: the seamDiffEmpty re-anchor edits test-bgNosub.js, which sits INSIDE this gate's
// diffedPathList, so this baseline must INCLUDE that edit. This time the seam re-anchor and this one
// travel in the SAME commit, and the tag below is cut ON that commit, so no intermediate commit
// exists where this gate is red on another gate's fix. build.js also moved (conservation gate),
// which is a ruled framework change and the other reason this base advances.
// SECOND MOVE 2026-09-02: the (iii) re-anchor commit edits test-bgNosub.js again, so this base
// advances again, to the tag cut on THAT commit. Same rule, same mechanism, one commit later.
// RE-ANCHOR 2026-09-02 (JOBS 5+6): the same rule, a third time tonight - this commit edits test-bgNosub.js
// inside this gate's diffed paths, so the base is the tag cut ON this commit; lib/bridge-framework
// moved in JOB 5 (both write doors, the fake driver, two twin repairs) and build.js in JOBS 5b and 6.
// RE-ANCHOR D 2026-09-03 (TWILIGHT_ARROW): a887bad moved bgNosub conjunct (iii) by editing test-bgNosub.js, which is
// inside this gate's diffed paths, so (a)'s baseline moves to a tag cut on THIS commit. (a887bad's message said the
// tag would be cut on a887bad itself; that was wrong - this file was not edited there. Corrected here, not amended.)
// RE-ANCHOR 2026-09-15 (RADIANT_QUEST), forge embed-text revision P8 (PLAN-forgeEmbedText-091426.md R-ET-6/7):
// postJudgeRegistryJob6-090826 (decc903) -> postEmbedTextP7-091526. CENSUS AT THE RE-ANCHOR (this gate's own numstat over its six
// declared paths), every line attributed by git log, in three ruled groups:
//   TQ's judge refinement, committed as the campaign's baseline by HANDOFF decision 0 (d606804, 7d84613): bridge-maker/lib
//     llmClient.js, ollamaJudgeClient.js, selectCandidateSchema.js, sourceWindow.js; bridge-framework bridge-framework.js,
//     bridgePluginContract.js, componentIdeaSplitter.js, evidenceRenderer.js, judgeComponent.js, test/test-bgDerived.js;
//     interfaces.js | 10/1
//   TQ's named subject set (021d1d7) build.js | 30/2, and its own seamDiffEmpty re-anchor (8642e6d) test/test-bgNosub.js
//   the campaign: P2 (a97bfdd) + P4 (7bfd1be) lib/vocabulary/ (vocabulary.js, vocabulary-definitions.js,
//     test/test-embedTextVocabulary.js), and THIS commit's edit to test/test-bgNosub.js (three BG anchors) — inside this
//     gate's diffed paths, so the base is the tag cut ON this commit (the standing rule above, applied again).
// THE SIX DECLARED PATHS ARE UNCHANGED — the baseline moves, the scope never widens — and apps/graph-builder/test/ remains
// OUTSIDE them, so moving THIS constant cannot cascade. The RED-OBSERVED range below is untouched and still moves.
// RE-ANCHOR 2026-09-15 (RADIANT_QUEST), forge embed-text revision P9: postEmbedTextP7-091526 (53c2ff2) -> postEmbedTextP9-091526. The numstat over
// the six declared paths from the P7 tag is EMPTY at the head before this commit (P9 touched no bridge, bridge-maker, build.js,
// interfaces.js or vocabulary file); this base moves ONLY because THIS commit edits lib/bridge-framework/test/test-bgNosub.js (the
// two BG anchors above), which is inside the diffed paths — the standing rule, applied again. Six paths unchanged; tag cut ON this commit.
// RE-ANCHOR 2026-09-15 (SCARLET_DELTA, ruling R-BR-19 by PRISM_COMPASS), bridge revision B6: postEmbedTextP9-091526 (77ce7d9) ->
// bridgeRevisionB6-091526. Unlike every move above, this base moves because the BRIDGE REVISION IS A FRAMEWORK CHANGE BY DESIGN
// (text-node lookup, neighbour-vote scoring, retrieval as a method registry), merged into this branch before the forge P9 tag was
// merged in at 958287f. CENSUS AT THE RE-ANCHOR (this gate's own numstat from postEmbedTextP9-091526 over its six declared paths,
// 19 paths, every line attributed by git log --first-parent postEmbedTextP9-091526..958287f):
//   R1   (def9486) lib/bridge-framework/evidenceRenderer.js | 18/9
//   R1   (910e159) lib/bridge-framework/test/test-bgThree.js | 1/1
//   R1   (995f1c5) + B4 (db7380b) lib/bridge-framework/test/test-bgDerived.js | 525/8
//   B1   (5e51845) + B1b (5010d5c) lib/bridge-framework/candidateRetrieval.js | 546/1, neighbourVote.js | 415/0,
//        test/test-neighbourVote.js | 435/0, test/testSupport/toyEmbedTextScenario.js | 463/0
//   B1 + B3b (1d100d2) + B1b (5010d5c, 5dbb52d) lib/bridge-framework/test/test-bgEts.js | 652/0
//   B3a  (3545117) lib/bridge-framework/bridgePluginContract.js | 89/20, test/test-bgDecl.js | 278/6,
//        test/fixtures/toyBridge/forges/toy/bridges/toyDerivedPlugin.js | 1/1
//   B3b  (1d100d2) lib/bridge-framework/graphReader.js | 116/7, graphSeamRules.js | 135/5, test/test-bgBolt.js | 120/3,
//        test/testSupport/boltDriverDouble.js | 101/6, test/testSupport/toyEmbedTextBoltGraph.js | 129/0
//   B4   (db7380b) lib/bridge-framework/bridge-framework.js | 458/50, graphDouble.js | 96/4, test/test-bgNosub.js | 10/1 (conjunct k)
//   B5   (0a8289b) none of the 19 — its one path, forges/edfi/bridges/edfiCedsDerivedPlugin.js, is outside the declared paths.
// bridge-maker/, build.js, interfaces.js and lib/vocabulary/: UNTOUCHED since postEmbedTextP9-091526. PESC's OTHER conjuncts (25 of
// 26, the BG-PLUGIN-PESC, BG-COMPOSE-PESC c and BG-SEAT-PESC sections, all green before and after this move) re-prove that the two
// PESC plugins still compose through the seam over the revised framework. THE SIX DECLARED PATHS ARE UNCHANGED, no exclusion added;
// the tag is cut ON the B6 re-pin commit. The RED-OBSERVED range below is untouched; this conjunct's twin was re-observed red.
// ═══ RE-ANCHOR (a), 2026-09-29 (WILD_PORTAL; RULING EBONY_DREAM), SIF replacement merge gate M1 ═══
// bridgeRevisionB6-091526 -> postM1PescComposeA-092926, the tag cut ON this re-anchor commit (the standing rule: M1's bgNosub
// re-anchors edit test-bgNosub.js, INSIDE these six paths, so any earlier base leaves (a) red on another gate's fix).
// CENSUS AT THE RE-ANCHOR (this gate's own diff from bridgeRevisionB6-091526 over its six declared paths, on the merged head
// 51e008f): 57 paths, every one attributed by git log, all ruled and blessed SIF-replacement campaign work. No commit between
// bridgeRevisionB6-091526 and sifReplacementBase touches these paths. Grouped by the phase(s) that touched each path:
//   V1           lib/vocabulary/vocabulary.js, test/test-mappingProperties.js, test/test-sifEdgeVocabulary.js,
//                test/test-sifVocabularyInvariance.js, test/testSupport/pureProxyFingerprintProbe.js
//   V1 + M1      lib/vocabulary/vocabulary-definitions.js (V1's definitions; M1's HAS_CHILD Field -> Field text, e96c847)
//   B1           test/test-bgPromptScan.js and two toy fixtures (a branch-cut block, the identifier list)
//   B1..B3a      promptIdentifierScan.js
//   B1..B4p      bridge-framework.js (B1 B2 B3a B3b B4a B4c B4p), bridgePluginContract.js (B1 B2 B3a B4a B4p), judgeComponent.js (B1 B3a B3b)
//   B2           bridge-maker/lib/judgeProviderRegistry.js, judgeConfigRecord.js, test/test-bgJudgeConfig.js, test/test-bgProducer.js,
//                test/testSupport/toyBridgeScenario.js, one branch-cut block
//   B2 + later   decisionBlock.js (B2 B3a B4a B4p); bridge-maker/lib/debugJudge.js, llmClient.js, ollamaJudgeClient.js and
//                apps/graph-builder/interfaces.js (B2 B3b)
//   B3a (+B3b)   predicateSource.js, bridge-maker/lib/selectCandidateSchema.js, evidenceRenderer.js, test/test-bgJudgeSlot.js, one block
//   B3b          test/test-bgJudgePredicate.js, test/test-bgReplay.js, one block; test/test-bgThree.js (B3b B4c)
//   B4p / B4a    judgmentPartition.js + test/test-bgJudgmentPartition.js (B4a B4p); materialisationFanout.js,
//                test/test-bgMaterialisationFanout.js, test/testSupport/toyInstanceScenario.js (B4a); two toy fixtures (B4p)
//   B4b          materialiser.js, test/test-bgMaterialiseFanout.js, two branch-cut fixtures
//   B4c          conflictDetector.js, sssomExporter.js and nine test/fixture files (branch-cut blocks, SSSOM, counts, forensics)
//   M1           test/test-bgNosub.js (the three BG-SEAM-UNTOUCHED re-anchors, postM1*-092926)
// build.js: UNTOUCHED. WHY THE MOVE IS WIDE: lane-B builders ran six of the 31 lock suites, and this suite was not one of them, so
// this conjunct never saw lane B until the merge (EBONY_DREAM, logged as a process gap). PESC's OTHER 25 conjuncts were green
// before and after the move and re-prove the two PESC plugins compose through the revised seam. THE SIX DECLARED PATHS ARE
// UNCHANGED, no exclusion added. Fresh scratch red observed against THIS tag (DEVLOG-M1).
// ═══ RE-ANCHOR (a), 2026-09-29 (INDIGO_FLAME; RULING EBONY_DREAM), SIF replacement phase D1 ═══
// postM1PescComposeA-092926 -> postD1PescComposeA-092926, the tag cut ON this re-anchor commit. CENSUS: this gate's own diff from
// postM1PescComposeA-092926 over its six declared paths, at D1's head 4bf5d43, is exactly two paths, both supervisor-authorised
// roster edits for the new SIF derived plugin (forges/sif260928/bridges/, outside the six paths):
//   D1           lib/bridge-framework/test/test-bgJudgeSlot.js (one SHIPPED_PLUGIN_LIST row, 155fbe8),
//                lib/bridge-framework/test/test-bgDecl.js (EXPECTED_SHIPPED_DECLARING_PLUGIN_COUNT 3 -> 4, 4bf5d43)
// No framework source moved. THE SIX DECLARED PATHS ARE UNCHANGED, no exclusion added. Fresh scratch red observed against THIS
// tag (DEVLOG-D1).
// ═══ RE-ANCHOR (a), 2026-09-29 (IVORY_MIRROR; RULING EBONY_DREAM), SIF replacement phase B6 ═══
// postD1PescComposeA-092926 -> postB6PescComposeA-092926, the tag cut ON this re-anchor commit, LAST of B6's four moves. CENSUS: this
// gate's own diff from postD1PescComposeA-092926 over its six declared paths, at B6's head 34e9c23, is exactly five paths, all B6's:
//   B6 harvest fix (7047e35)  apps/graph-builder/interfaces.js (harvest JSDoc names edgeTypeList), apps/graph-builder/lib/build.js
//                             (the relationship harvest takes the block's harvestEdgeTypeList), lib/bridge-framework/bridge-framework.js
//                             (the run report and each block entry carry it), lib/bridge-framework/graphDouble.js (the double's harvest
//                             mirrors the narrowing and keeps a list a list);
//   B6 re-anchors 2 and 3     lib/bridge-framework/test/test-bgNosub.js (ea07251, 34e9c23).
// The PESC plugins still compose through the seam: this gate's other 25 conjuncts were green before the move. THE SIX DECLARED PATHS
// ARE UNCHANGED, no exclusion added. Fresh scratch red observed against THIS tag (DEVLOG-B6).
// ═══ RE-ANCHOR (a), 2026-09-29 (ELECTRIC_PEAK; pre-authorised by the common brief's economy rules), SIF replacement phase B7 ═══
// postB6PescComposeA-092926 -> postB7PescComposeA-092926, the tag cut ON this re-anchor commit, B7's only move. CENSUS: this gate's
// own diff from postB6PescComposeA-092926 over its six declared paths, at B7's head cf52343, is exactly three paths, all B7's:
//   B7 index-backed endpoint matches (cf52343)  lib/bridge-framework/graphWriter.js (both endpoint matches labelled ForgedNode),
//                             lib/bridge-framework/test/testSupport/boltDriverDouble.js (mirrors the labelled shapes, honours the label),
//                             lib/bridge-framework/test/test-bgBolt.js (toy states carry ForgedNode; conjunct l and its two twins).
// The PESC plugins still compose through the seam: this gate's other 25 conjuncts were green before the move. THE SIX DECLARED PATHS
// ARE UNCHANGED, no exclusion added. Fresh scratch red observed against THIS tag (DEVLOG-B7).
// (The two re-anchors below were made on branch jevJudgeProvider, in parallel with the SIF line; their tags stay valid there.)
// RE-ANCHOR 2026-09-29 (COPPER_LOOM, TQ-directed), Jev judge provider: bridgeRevisionB6-091526 (0831ff5) -> jevJudgeProvider-092926.
// The Jev provider is a FRAMEWORK CHANGE BY DESIGN (a fourth judge row, and the renderer's split question for it). CENSUS AT THE
// RE-ANCHOR (this gate's own numstat from bridgeRevisionB6-091526 over its six declared paths, 5 paths, all from ONE commit, ca89b2c):
//   bridge-maker/lib/jevJudgeClient.js 274/0 (new), bridge-maker/lib/judgeProviderRegistry.js 10/0,
//   lib/bridge-framework/evidenceRenderer.js 57/5 (text prompt byte-identical; choiceQuestion added),
//   lib/bridge-framework/judgeComponent.js 1/1, lib/bridge-framework/test/test-bgDerived.js 2/2 (twin retargeted).
// THE SIX DECLARED PATHS ARE UNCHANGED, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-09-30 (COPPER_LOOM, TQ-directed), jevOpus cascade: jevJudgeProvider-092926 (aa62de1) -> jevOpusCascade-093026.
// CENSUS (numstat from jevJudgeProvider-092926 over the six declared paths, 3 paths, all from ONE commit, be7ae01):
//   bridge-maker/lib/jevOpusJudgeClient.js 131/0 (new), bridge-maker/lib/judgeProviderRegistry.js 10/0,
//   bridge-maker/lib/jevJudgeClient.js 4/0 (additive evidence fields). Six declared paths unchanged; tag cut ON this commit.
// RE-ANCHOR 2026-09-30 (COPPER_LOOM, TQ-directed), merge of the Jev providers onto the SIF line: postB7PescComposeA-092926 ->
// postJevMergePescComposeA-093026. CENSUS (numstat from postB7PescComposeA-092926 over the six declared paths, 6 paths, all the Jev
// work, merged at 07605e6 plus the judgeConfig fix): bridge-maker/lib/jevJudgeClient.js 281/0, jevOpusJudgeClient.js 136/0,
// judgeProviderRegistry.js 20/0, lib/bridge-framework/evidenceRenderer.js 57/5, judgeComponent.js 1/1, test/test-bgDerived.js 2/2.
// Six declared paths unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-09-30 (IVORY_ECHO; WORKORDER-jevRelations-093026 R1, COPPER_LOOM supervising), Jev names the relation:
// postJevMergePescComposeA-093026 -> postJevRelationsR1PescComposeA-093026. CENSUS (numstat from postJevMergePescComposeA-093026
// over the six declared paths, 2 paths, both from ONE commit, c031ee7): bridge-maker/lib/jevJudgeClient.js 148/36 (the relation
// question under judgeSlot-v1; the wording hash in the model identity), bridge-maker/lib/jevOpusJudgeClient.js 5/1 (comments only).
// Six declared paths unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-09-30 (IVORY_ECHO; WORKORDER-jevRelations-093026 R2, COPPER_LOOM supervising), Ed-Fi takes judge-named
// relations: postJevRelationsR1PescComposeA-093026 -> postJevRelationsR2PescComposeA-093026. CENSUS (numstat from
// postJevRelationsR1PescComposeA-093026 over the six declared paths, 1 path, from ONE commit, e96ddb4):
// lib/bridge-framework/test/test-bgJudgeSlot.js 4/2 (a roster edit: BG-JUDGESLOT d's SHIPPED_PLUGIN_LIST row for
// edfiCedsDerivedPlugin now resolves to derivedJudgeSlot; D1 precedent). The plugin itself lives under forges/, outside
// the six paths. No framework source moved. Six declared paths unchanged, no exclusion added; the tag is cut ON this commit.
// RE-ANCHOR 2026-09-30 (MARBLE_BRIDGE; QUIET_ORBIT ruling, PESC release forge F1): postJevRelationsR2PescComposeA-093026 ->
// postPescF1PescComposeA-093026. CENSUS (numstat from postJevRelationsR2PescComposeA-093026 over the six declared paths, 1 path,
// from ONE commit, 3388011): lib/bridge-framework/test/test-bgNosub.js 13/1 (the BG-SEAM-UNTOUCHED re-anchor to
// postPescF1SeamDiffEmpty-093026, which the new PESC release bundle required). No framework source moved; the release forge's
// shared library lives under lib/pesc-release-forge/, outside the six paths. Six declared paths unchanged, no exclusion added;
// the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-01 (AMBER_PORTAL; pre-authorised, NOTES-supervisor item 5, PESC release forge F5): postPescF1PescComposeA-093026 ->
// postPescF5PescComposeA-100126. CENSUS (numstat from postPescF1PescComposeA-093026 over the six declared paths, 1 path, from
// TWO commits, cceeeb2 and bb718ad): lib/bridge-framework/test/test-bgNosub.js 13/2 (the BG-SEAM-UNTOUCHED (iii) and
// seamDiffEmpty re-anchors to postPescF5ForgeFrameworkIii-100126 and postPescF5SeamDiffEmpty-100126, which QUIET_ORBIT's ruled
// round-trip harness fix 39f0502 required). That fix lives in lib/forge-framework/, outside the six paths. Six declared paths
// unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-01 (COPPER_MARBLE; pre-authorised, NOTES-supervisor item 5, PESC bridge B1): postPescF5PescComposeA-100126 ->
// postPescB1PescComposeA-100126. CENSUS (numstat from postPescF5PescComposeA-100126 over the six declared paths, 2 paths, from
// ONE commit, 3d62fa6): lib/bridge-framework/test/test-bgDecl.js 3/1 and lib/bridge-framework/test/test-bgJudgeSlot.js 4/1 (the
// shipped-plugin roster literals for the new pescCollegeTranscript1v8v0CedsDerivedPlugin, ruled by QUIET_ORBIT). No framework
// source moved. Six declared paths unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-01 (QUIET_CIPHER; pre-authorised, NOTES 5; QUIET_ORBIT's merge directive: ONE anchor on the merged head
// naming both lanes): postPescB1PescComposeA-100126 -> postPescF6B1MergedPescComposeA-100126. CENSUS (numstat from the last
// common anchor postPescF5PescComposeA-100126 over the six declared paths, 3 paths, both lanes, test files only):
//   B1 (3d62fa6): lib/bridge-framework/test/test-bgDecl.js 3/1, lib/bridge-framework/test/test-bgJudgeSlot.js 4/1 (the
//     shipped-plugin roster literals);
//   F6 (2ca62ea, 93c2709, the rebased a07552e and b7d4337): lib/bridge-framework/test/test-bgNosub.js 12/1 (the two
//     BG-SEAM-UNTOUCHED seamDiffEmpty re-anchors for the six new release bundles' entry modules).
// F6's own two intermediate re-anchors of this constant (postPescF6PescComposeA-100126, postPescF6EportfolioPescComposeA-100126)
// were dropped in the rebase. No framework source moved. Six declared paths unchanged, no exclusion added; the tag is cut ON
// this re-anchor commit.
// RE-ANCHOR 2026-10-01 (COPPER_MARBLE; pre-authorised, NOTES-supervisor item 5, goldJev lane A): postPescF6B1MergedPescComposeA-100126 ->
// postGoldJevAPescComposeA-100126. CENSUS (numstat from postPescF6B1MergedPescComposeA-100126 over the six declared paths, 1 path, from ONE
// commit, 2cfe657): apps/graph-builder/apps/bridge-maker/lib/jevJudgeClient.js 3/1 (the Jev client retries the edge proxy's
// 520-524 like the 50x family; one 520 killed jevBuild2's SIF run; ruled by QUIET_ORBIT, its test b0b39ca). Six declared
// paths unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-02 (ELECTRIC_MEADOW; pre-authorised, NOTES 5 and RESUME-100226 lane I, merge of pescBridges/B2x into goldJev/next):
// postGoldJevAPescComposeA-100126 -> postGoldJevNextB2xPescComposeA-100226. CENSUS (numstat from postGoldJevAPescComposeA-100126 over
// the six declared paths, 2 paths, from ONE commit, B2x's a6f9ec8, arriving by the merge 2ff7bba): lib/bridge-framework/test/test-bgDecl.js
// 3/1 and lib/bridge-framework/test/test-bgJudgeSlot.js 4/0 (the roster literals for the Document Request and Document Response
// derived plugins). B2x's own anchor postPescB2xPescComposeA-100126 is superseded by this one. No framework source moved. Six
// declared paths unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-02 (ELECTRIC_MEADOW; pre-authorised, NOTES 5, lane I, merge of eportfolio/E into goldJev/next as cd56439):
// postGoldJevNextB2xPescComposeA-100226 -> postGoldJevNextEPescComposeA-100226. CENSUS (numstat from
// postGoldJevNextB2xPescComposeA-100226 over the six declared paths, 3 paths): lib/bridge-framework/test/testSupport/toyBridgeScenario.js
// 12/2 (E's 1d5e80d: a scenario may pass its own hangGuardMs), lib/bridge-framework/test/test-bgJudgeSlot.js 3/0 (E's roster row) and
// lib/bridge-framework/test/test-bgDecl.js 5/1 (E's roster count, merged by union to 8 with lane I's dated merge note). E's own anchor
// postPescEPescComposeA-100126 is superseded by this one. No framework source moved. Six declared paths unchanged, no exclusion
// added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-02 (ELECTRIC_MEADOW; pre-authorised, NOTES 5, lane I, merge of pescBridges/B1x into goldJev/next as b36b7c3):
// postGoldJevNextEPescComposeA-100226 -> postGoldJevNextB1xPescComposeA-100226. CENSUS (numstat from
// postGoldJevNextEPescComposeA-100226 over the six declared paths, 2 paths): lib/bridge-framework/test/test-bgDecl.js 5/1 (B1x's
// roster count, merged by union to 11 with lane I's dated note) and lib/bridge-framework/test/test-bgJudgeSlot.js 5/0 (B1x's three
// rows). B1x's own anchor postPescB1xPescComposeA-100126 is superseded by this one. No framework source moved. Six declared paths
// unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-02 (PRISM_LATTICE; pre-authorised, NOTES-supervisor items 5 and 21, goldJev lane F): postGoldJevAPescComposeA-100126 ->
// postEdfiCrosswalkOutFPescComposeA-100226. CENSUS (numstat from postGoldJevAPescComposeA-100126 over the six declared paths, 4 paths, from ONE
// commit, 48af4af — the retirement of edfiCedsCrosswalkPlugin from the shipped-plugin roster literals, test files only, outside the
// frameworkFingerprint): lib/bridge-framework/test/test-bgJudgeConfig.js 1/1, test-bgJudgeSlot.js 1/1, test-bgPromptScan.js 1/1,
// test-bgSubjectDiscriminator.js 3/3 (one roster row each; the last also picks its two fixtures by name). Six declared paths unchanged,
// no exclusion added; the tag is cut ON this re-anchor commit.
// SECOND RE-ANCHOR 2026-10-02 (PRISM_LATTICE; pre-authorised, NOTES-supervisor item 5, goldJev lane F, BG-COMPOSE-PESC LAST after the two
// BG-SEAM-UNTOUCHED moves): postEdfiCrosswalkOutFPescComposeA-100226 -> postEdfiCrosswalkOutFPescComposeB-100226. CENSUS (numstat from
// postEdfiCrosswalkOutFPescComposeA-100226 over the six declared paths, 2 paths, TEST files only): lib/bridge-framework/test/test-bgNosub.js
// 16/2 (its seamDiffEmpty and (iii) re-anchors, 0580451 and 371598e), lib/vocabulary/test/test-sifVocabularyInvariance.js 6/1 (the edfi G0
// proxy re-pin, dfc9d07). Six declared paths unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-02 (ELECTRIC_MEADOW; pre-authorised, NOTES 5, lane I, merge of edfiCrosswalkOut/F into goldJev/next as a134b27):
// postGoldJevNextB1xPescComposeA-100226 -> postGoldJevNextFPescComposeA-100226. CENSUS (numstat from
// postGoldJevNextB1xPescComposeA-100226 over the six declared paths, 6 paths, all lane F's, TEST files only): lib/bridge-framework/test/
// test-bgJudgeConfig.js 1/1, test-bgJudgeSlot.js 1/1, test-bgPromptScan.js 1/1, test-bgSubjectDiscriminator.js 3/3 (the crosswalk
// plugin's roster rows, 48af4af), test-bgNosub.js 16/2 (F's BG-SEAM-UNTOUCHED re-anchors, 0580451 and 371598e; test-bgNosub 64/64 on the
// merge, so those two need no move here) and lib/vocabulary/test/test-sifVocabularyInvariance.js 6/1 (the edfi G0 proxy re-pin,
// dfc9d07). F's anchor postEdfiCrosswalkOutFPescComposeB-100226 is superseded by this one. No framework source moved. Six declared
// paths unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-02 (SOLAR_STREAM, lane C, successor of MIDNIGHT_HAVEN; pre-authorised, CAMPAIGN-goldJevFour + NOTES 5):
// postGoldJevAPescComposeA-100126 -> postCandidateRegistryCOnGoldJevAPescComposeA-100226. This time FRAMEWORK SOURCE DID MOVE,
// and that is the lane's whole job, not PESC's: candidate retrieval became a method registry (DESIGN-C-candidateRegistry.md).
// Rebased onto goldJev/A 937734f; it replaces lane C's earlier re-anchor (postCandidateRegistryCPescComposeA-100126, cut on
// the 2cfe657 base). CENSUS (numstat from postGoldJevAPescComposeA-100126 over the six declared paths, 9 paths, from TWO
// lane C commits, the registry move 88c4ed5 and the real-standard identity runner 302b783):
//   lib/bridge-framework/bridge-framework.js 15/398 (the two method rows moved out), bridgePluginContract.js 15/6 (field lists
//   read from the rows; duplicate method names refused at load), candidateRetrievalMethodRegistry.js 521/0 (NEW: the rows);
//   tests: test/candidateRegistryIdentity/captureToyIdentity.js 268/0, test-bgRetrievalRegistry.js 243/0 (NEW), test-bgDecl.js
//   7/5 and test-bgDerived.js 11/8 (twins retargeted to the moved text); 302b783: test/candidateRegistryIdentity/
//   runRealStandardIdentity.sh 64/0 and compareRealStandardIdentity.js 98/0 (NEW, proof instruments). PESC's own claim, that its plugins add ZERO framework
//   change, is untouched: no PESC file is in the range. Six declared paths unchanged, no exclusion added; the tag is cut ON
//   this re-anchor commit.
// MERGE 2026-10-02 (SUNSET_BEACON, lane FRESH, merge of candidateRegistry/C into goldJev/fresh): both lanes' census comments kept;
// goldJev/next's anchor kept here, re-anchored in the next commit after a fresh red names lane C's paths.
// RE-ANCHOR 2026-10-02 (SUNSET_BEACON; pre-authorised, NOTES 5, lane FRESH, merge of candidateRegistry/C into goldJev/fresh as 3fe62c6):
// postGoldJevNextFPescComposeA-100226 -> postGoldJevFreshCPescComposeA-100226. CENSUS (fresh red on 3fe62c6, numstat from
// postGoldJevNextFPescComposeA-100226 over the six declared paths, 9 paths, exactly lane C's census above): bridge-framework.js 15/398,
// bridgePluginContract.js 15/6, candidateRetrievalMethodRegistry.js 521/0, test/candidateRegistryIdentity/captureToyIdentity.js 268/0,
// compareRealStandardIdentity.js 98/0, runRealStandardIdentity.sh 64/0, test-bgDecl.js 7/5, test-bgDerived.js 11/8,
// test-bgRetrievalRegistry.js 243/0. Framework source moved BY DESIGN (lane C); no PESC file in the range. Six declared paths
// unchanged, no exclusion added; the tag is cut ON this re-anchor commit.
// RE-ANCHOR 2026-10-04 (VIOLET_OCEAN; pre-authorised, WORKORDER-mappingProvenance-100426 step 3, lane P; LAST of the lane's re-anchors):
// postGoldJevFreshCPescComposeA-100226 -> postMappingProvenancePPescComposeA-100426. CENSUS (fresh red on a626954, numstat from
// postGoldJevFreshCPescComposeA-100226 over the six declared paths, 22 paths, all lane P 9bace1b..a626954): framework source —
// bridge-framework.js 1/2, certificationCheck.js 20/6, conflictDetector.js 4/3, graphSeamRules.js 58/7, graphWriter.js 3/3,
// materialiser.js 56/18, bridge-maker/lib/judgeProviderRegistry.js 31/1, debugJudge.js 6/3 (comment), vocabulary.js 79/18,
// vocabulary-definitions.js 12/6; tests — test-bgMappingProvenance.js 232/0 (new), testSupport/capturedEdgeProvenanceDelta.js 75/0
// (new), test-bgBolt 2/1, test-bgConflict 2/2, test-bgFanoutConsumers 7/3, test-bgMaterialiseFanout 7/3, test-bgNosub 33/2,
// test-bgProducer 19/16, test-bgThree 9/7, toyBridgeScenario 5/1, test-mappingProperties 25/18, test-sifEdgeVocabulary 11/4.
// Framework source moved BY DESIGN (mappingKind / mappingSource / mappingConfidence on every mapping edge; provenanceTier retired
// from them, TQ 2026-10-04); no PESC file in the range. Six declared paths unchanged, no exclusion added; tag cut ON this commit.
// RE-ANCHOR 2026-10-04 (VIOLET_OCEAN, lane P second; the TQ-approved metadata additions): postMappingProvenancePPescComposeA-100426 ->
// postMappingProvenancePPescComposeB-100426. CENSUS (fresh red on 05d4d80): 2 paths — lib/vocabulary/vocabulary-definitions.js 10/10
// (the match relations described as judgments; StandardDefinition's kind/source lists) and lib/bridge-framework/test/test-bgNosub.js
// 13/2 (its two third re-anchors). No framework source, no PESC file. Six declared paths unchanged; tag cut ON this commit.
// RE-ANCHOR 2026-10-04 (VIOLET_OCEAN, lane P third; the docker fixtures and the forge seam re-anchors): ->
// postMappingProvenancePPescComposeC-100426. CENSUS (fresh red on the (iii) commit): 1 path, lib/bridge-framework/test/test-bgNosub.js
// 5/1 (its (iii) re-anchor). No framework source, no PESC file. Six declared paths unchanged; tag cut ON this commit.
// RE-ANCHOR 2026-10-04 (VIOLET_OCEAN, lane P fourth; TQ's standardKind + standardUsageTips): -> postMappingProvenancePPescComposeD-100426.
// CENSUS (fresh red): 3 paths — vocabulary.js 8/0 (STANDARD_KIND), vocabulary-definitions.js 1/1 (StandardDefinition text),
// test-bgNosub.js 12/2 (its two re-anchors). No framework source, no PESC file. Six declared paths unchanged; tag cut ON this commit.
// RE-ANCHOR 2026-10-04 (VIOLET_OCEAN, lane P fifth; the self-audit fix): -> postMappingProvenancePPescComposeE-100426. CENSUS (fresh red
// on 98f3da6): 1 path, lib/bridge-framework/test/testSupport/capturedEdgeProvenanceDelta.js 5/1 (refuses an unregistered judge by name).
// Test support only; no framework source, no PESC file. Six declared paths unchanged; tag cut ON this commit.
// RE-ANCHOR 2026-10-05 (EMERALD_OCEAN, leftovers lane R, LAST of the lane's re-anchors; pre-authorised): ->
// postLeftoversRPescComposeA-100526. CENSUS (fresh red in fleet f1 at 8e418e6, numstat from postMappingProvenancePPescComposeE-100426):
// 5 paths — apps/graph-builder/lib/build.js 63/22 (d39755c: the fidelity row is the R-1 runner's report, FINDING 5-A),
// lib/vocabulary/vocabulary.js 13/2 (BUILD_ATTESTATION_VERDICT), lib/vocabulary/vocabulary-definitions.js 1/1 (StandardDefinition's
// kind + tips read from the root), lib/vocabulary/test/test-sifVocabularyInvariance.js 9/4 (the ruled PROXY re-pins, d84bd9a),
// lib/bridge-framework/test/test-bgNosub.js 27/3 (lane R's three BG re-anchors). No lib/bridge-framework SOURCE, bridge-maker or
// interfaces.js change: the frameworkFingerprint did not move. Path list byte-identical.
// RE-ANCHOR 2026-10-05 (EMERALD_OCEAN, leftovers lane R follow-up ordered by VIOLET_VALLEY; pre-authorised): ->
// postLeftoversR529PescComposeA-100526. CENSUS (numstat from postLeftoversRPescComposeA-100526 over the six declared paths, 1 path, from ONE
// commit, 3242811): apps/graph-builder/apps/bridge-maker/lib/jevJudgeClient.js 3/1 (the Jev client retries 529 'system_overloaded' like
// 520-524; one 529 killed metaBuild1's SIF run). Same species as 2cfe657's re-anchor. Path list byte-identical; tag cut ON this commit.
// RE-ANCHOR 2026-10-06 (SILVER_ECHO, campaign P0; pre-authorised, NOTES 5; LAST of the campaign's re-anchors): ->
// postCampaignP0PescComposeA-100626. CENSUS (numstat from postLeftoversR529PescComposeA-100526 over the six declared paths) at c914543,
// thirteen paths, all campaign P0:
//   lib/bridge-framework SOURCE — THE frameworkFingerprint MOVES (a decision block frozen from now on carries the new one; every
//   stored block keeps its id and still replays: the plain-build drift check does not compare the fingerprint):
//     judgeComponent.js 23/3 (W-B-7: an alreadyPresent put whose stored answer differs is refused), bridgePluginContract.js 8/0
//     (W-B-10: RUN_REPORT_RESULT_KEYS 15 + RUN_REPORT_OPTIONAL_RESULT_KEYS), bridge-framework.js 6/6 (W-B-10: the "stays at 13"
//     comments rewritten; no code);
//   interfaces.js 2/0 (W-B-10 mirror); build.js 9/27 (W-C-11);
//   lib/vocabulary: graph-contract.js 260/0, tools/emitGraphContractJson.js 52/0, vocabulary.js 3/0, test/test-graphContract.js 133/0
//     (the W-A declarations);
//   bridge-framework tests: test-bgReplay.js 29/5 (W-B-7 conjunct g), testSupport/toyBridgeScenario.js 4/2, test-bgSubjectDiscriminator.js
//     2/1 (13 -> 15), test-bgNosub.js 21/4 (BG-NOSUB (i) 13 -> 15 and the three BG re-anchors).
// Path list byte-identical; tag cut ON this commit.
// RE-ANCHOR 2026-10-06 (SILVER_ECHO, campaign P0, second; pre-authorised): postCampaignP0PescComposeA-100626 ->
// postCampaignP0PescComposeB-100626. CENSUS (numstat from postCampaignP0PescComposeA-100626 over the six declared paths) at 202a871:
// ONE path, lib/bridge-framework/test/test-bgJudgePredicate.js 1/1 (a1af62e: its cachePayloadDropsPredicate twin re-anchored on
// W-B-7's putPayload line, found by fleet p0a). No framework source moved since the first P0 anchor. Path list byte-identical;
// tag cut ON this commit.
// RE-ANCHOR 2026-10-06 (CARDINAL_RIVER, campaign P2; pre-authorised, VIOLET_VALLEY 17:42Z standing rule; LAST of P2's re-anchors):
// postCampaignP0PescComposeB-100626 -> postCampaignP2PescComposeA-100626. CENSUS (numstat from postCampaignP0PescComposeB-100626 over the
// six declared paths) at 996a907, eleven paths, all campaign P2:
//   lib/bridge-framework SOURCE — UNTOUCHED: the frameworkFingerprint does NOT move (the W-A-1 and W-B-13 bridge halves were deferred
//     to P3 for exactly this reason, VIOLET_VALLEY 17:42Z); the one bridge-framework path is test/test-bgNosub.js 33/3 (the three
//     BG-SEAM-UNTOUCHED re-anchors, fb4b303 33e2894 996a907);
//   build.js 207/28 (W-A-3/4/8/11, W-B-13, W-C-8, W-C-21, R1 53cc1af);
//   lib/vocabulary: graph-contract.js 169/44, vocabulary.js 46/159, vocabulary-definitions.js 15/10, and six tests (the census of
//     BG-SEAM-UNTOUCHED (ii), 33e2894). interfaces.js and bridge-maker/: untouched.
// Path list byte-identical; tag cut ON this commit.
// RE-ANCHOR 2026-10-06 (CARDINAL_RIVER, campaign P2, second; pre-authorised): postCampaignP2PescComposeA-100626 ->
// postCampaignP2PescComposeB-100626. CENSUS (numstat from postCampaignP2PescComposeA-100626 over the six declared paths) at f2dea5b: TWO
// paths — build.js 8/3 (the self-audit roundTripRowFor fix, fdc4167) and lib/bridge-framework/test/test-bgNosub.js 9/2 (the second
// (iii) and seamDiffEmpty re-anchors). Bridge-framework SOURCE still untouched. Path list byte-identical; tag cut ON this commit.
// RE-ANCHOR 2026-10-06 (CARDINAL_RIVER, campaign P2, third; pre-authorised): postCampaignP2PescComposeB-100626 -> postCampaignP2PescComposeC-100626.
// CENSUS at 9b6c2cf: TWO paths — lib/vocabulary/graph-contract.js 1/1 (standardUsageTips required: false, 462d922) and
// lib/bridge-framework/test/test-bgNosub.js 8/2 (the (ii) and seamDiffEmpty re-anchors). Bridge-framework SOURCE still untouched.
// RE-ANCHOR 2026-10-06 (CARDINAL_RIVER, campaign P2, fourth; pre-authorised): -> postCampaignP2PescComposeD-100626. CENSUS at 2d24bd5:
// ONE path, lib/bridge-framework/test/test-bgNosub.js 7/2 (the (iii) and seamDiffEmpty re-anchors). Bridge-framework SOURCE untouched.
// RE-ANCHOR 2026-10-06 (CARDINAL_RIVER, campaign P2, fifth; pre-authorised): -> postCampaignP2PescComposeE-100626. CENSUS: TWO paths —
// lib/vocabulary/graph-contract.js 3/1 (6122536, old SIF label family) and lib/bridge-framework/test/test-bgNosub.js 7/2 (its re-anchors).
// ═══ RE-ANCHOR, 2026-10-06 (CARDINAL_HORIZON; campaign P3, BG-COMPOSE-PESC; pre-authorised by the P3 work order) ═══ postCampaignP2PescComposeE-100626 ->
// postCampaignP3PescCompose-100626, tag cut ON this commit. CENSUS at HEAD before the move (git diff --shortstat postCampaignP2PescComposeE-100626 over this gate's own
// paths): 65 files changed, 2360 insertions(+), 282 deletions(-); 65 file(s) — the P3 entries W-B-1..14, W-C-1..17, ruling B (DEVLOG-P3). Path list
// byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-07 (GOLDEN_ECHO; campaign P4b, BG-COMPOSE-PESC; pre-authorised by the P4 work order) ═══ postCampaignP3PescCompose-100626 ->
// postCampaignP4bPescCompose-100726, tag cut ON this commit. CENSUS at HEAD before the move: 2 paths — apps/graph-builder/lib/build.js 4/7 (G17 comment) and
// lib/bridge-framework/candidateRetrieval.js 1/1 (W-C-19: two literal NULs written as \u0000, the same string at run time). Path list
// byte-identical; nothing excluded.
// RE-ANCHOR 2026-10-07 (GOLDEN_ECHO, campaign P4b, BG-COMPOSE-PESC, second; pre-authorised): postCampaignP4bPescCompose-100726 -> postCampaignP4bPescComposeB-100726, tag ON this
// commit. CENSUS: ONE path, lib/bridge-framework/test/test-bgNosub.js (its own (iii) and seamDiffEmpty re-anchors). Bridge-framework SOURCE unchanged since the first.
// ═══ RE-ANCHOR, 2026-10-07 (BRONZE_SIGNAL; G21 omission declaration; pre-authorised by WORKORDER-G21) ═══ BG-COMPOSE-PESC postCampaignP4bPescComposeB-100726
// -> postCampaignG21PescCompose-100726, tag ON this commit. CENSUS at c049bc8: 3 paths — build.js 9/3, graph-contract.js 3/0,
// vocabulary-definitions.js 1/1 (G21). Bridge-framework SOURCE unchanged. Path list byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-07 (BRONZE_SIGNAL; G21b comment text; pre-authorised) ═══ BG-COMPOSE-PESC postCampaignG21PescCompose-100726 ->
// postCampaignG21bPescCompose-100726, tag ON this commit. CENSUS: ONE path, lib/bridge-framework/test/test-bgNosub.js (its own
// G21b (iii) and seamDiffEmpty re-anchors). Bridge-framework SOURCE unchanged.
// ═══ RE-ANCHOR, 2026-10-08 (PRISM_CASCADE; forgeClean lane CLEAN, G19; pre-authorised by WORKORDER-CLEAN) ═══ BG-COMPOSE-PESC postCampaignG21bPescCompose-100726 ->
// postForgeCleanPescCompose-100826, tag ON this commit. CENSUS at 8d6de25 over this gate's paths: 4 files — lib/vocabulary/vocabulary.js 3/0 and
// vocabulary-definitions.js 3/1 (HAS_DEFINITION), lib/vocabulary/test/test-sifEdgeVocabulary.js 3/1 (ledger), lib/bridge-framework/test/test-bgNosub.js
// 5/1 (its own (ii) re-anchor). Bridge-framework SOURCE unchanged. Path list byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-08 (PRISM_CASCADE; forgeClean lane CLEAN, G20 contract declaration; pre-authorised) ═══ BG-COMPOSE-PESC postForgeCleanPescCompose-100826 ->
// postForgeCleanPescComposeB-100826, tag ON this commit. CENSUS at d0dce87 over this gate's paths: 3 files — lib/vocabulary/graph-contract.js 3/0,
// lib/vocabulary/test/test-sifEdgeVocabulary.js 3/2, lib/bridge-framework/test/test-bgNosub.js 4/1 (its (ii) re-anchor, whose comment says
// graph-contract.js 4/0: the measured figure is 3/0). Bridge-framework SOURCE unchanged. Path list byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-08 (PRISM_CASCADE; forgeClean lane CLEAN, the scratch-lifecycle rulings; pre-authorised) ═══ BG-COMPOSE-PESC
// postForgeCleanPescComposeB-100826 -> postForgeCleanPescComposeC-100826, tag ON this commit. CENSUS at c707945 over this gate's paths: 3 files —
// apps/graph-builder/interfaces.js 6/0 (the retain verb declared), apps/graph-builder/lib/build.js 8/1 (the deliverable retained),
// lib/bridge-framework/test/test-bgNosub.js 7/1 (its seamDiffEmpty re-anchor). Bridge-framework SOURCE unchanged. Path list byte-identical.
// RE-ANCHOR 2026-10-08 (PRISM_CASCADE, forgeClean CLEAN, BG-COMPOSE-PESC, fourth; pre-authorised): postForgeCleanPescComposeC-100826 ->
// postForgeCleanPescComposeD-100826, tag ON this commit. CENSUS: ONE path, lib/bridge-framework/test/test-bgNosub.js 4/1 (its (iii) re-anchor).
// ═══ RE-ANCHOR, 2026-10-08 (ONYX_SUMMIT; forgeClean lane REFORGE; pre-authorised) ═══ BG-COMPOSE-PESC postCampaignG21bPescCompose-100726 ->
// postForgeCleanReforgePescCompose-100826, tag cut ON this commit. CENSUS at 39669479: 5 paths, all REFORGE's — build.js 73/3 (--judgeCacheOnly;
// fix 2), bridge-framework.js 5/1 (fix 1: the no-block branch reports the empty loaded-conservation summary), test-bgReplay.js 17/2 (its gate,
// conjunct e2), test-bgNosub.js (the re-anchors) and graph-contract.js 3/1 (the reforgeDeterminism gate). No PESC plugin or seam path.
// ═══ RE-ANCHOR AT THE MERGE, 2026-10-08 (PRISM_CASCADE; forgeClean R4 merge of lanes CLEAN d2aa1ab8 and REFORGE 89b25f55; pre-authorised by
// WORKORDER-R4) ═══ BG-COMPOSE-PESC: both lanes' anchors above -> postForgeCleanMergePescCompose-100826, tag cut ON the merge commit. CENSUS: the union of the two lanes'
// censuses above, and nothing else (the merge resolved only these anchor conflicts). Path list byte-identical; nothing excluded.
// ═══ RE-ANCHOR, 2026-10-09 (ONYX_DANCE; forgeClean lane CT17; pre-authorised by WORKORDER-CT17) ═══ BG-COMPOSE-PESC:
// postForgeCleanMergePescCompose-100826 -> postForgeCleanCT17PescCompose-100926, tag cut ON 33b3a340. CENSUS over this gate's paths, measured with
// its own command: 3 files, all test literals under lib/bridge-framework/test/ — test-bgDecl.js 3/1 (shipped declaring plugins 11 -> 12),
// test-bgJudgeSlot.js 2/0 (the College Transcript 1.7.0 plugin row) and test-bgNosub.js 5/1 (the seamDiffEmpty re-anchor). No framework source.
// ═══ RE-ANCHOR, 2026-10-09 (PRISM_SHARD; forgeClean lane FIX; pre-authorised) ═══ BG-COMPOSE-PESC postForgeCleanCT17PescCompose-100926 ->
// postFixReplayStampExit64PescCompose-100926, tag cut ON this commit. CENSUS over this gate's paths: interfaces.js, graph-contract.js,
// test-sifEdgeVocabulary.js, test-sifVocabularyInvariance.js, vocabulary.js and test-bgNosub.js (its re-anchors) — no bridge-framework source.
// ═══ RE-ANCHOR, 2026-10-10 (COPPER_NEXUS; forgeClean lane BM25; pre-authorised by the work order) ═══ BG-COMPOSE-PESC
// postFixReplayStampExit64PescCompose-100926 -> postBm25FulltextPescCompose-101026, tag cut ON this commit. CENSUS over this gate's
// paths: graph-contract.js (§10b fulltextIndexDeclaration and its name/CREATE helpers, lane BM25 e54693bb) and test-bgNosub.js (its
// re-anchors, this commit) — no bridge-framework source.
// ═══ RE-ANCHOR, 2026-10-12 (RADIANT_HORIZON; cedsRichness lane DES; pre-authorised by the work order) ═══ BG-COMPOSE-PESC
// postBm25FulltextPescCompose-101026 -> postDesLayersPescCompose-101226, tag cut ON this commit. CENSUS over this gate's paths:
// lib/bridge-framework/README.md (main 3e4cd28a, documentation pointers only), build.js (Phase A2 layers; standardCount), and lib/vocabulary/
// vocabulary.js, vocabulary-definitions.js, graph-contract.js, test-sifEdgeVocabulary.js, test-layerBlockKind.js (lane DES a3f6c081), plus
// test-bgNosub.js (its re-anchors, this commit) — no bridge-framework source.
// ═══ RE-ANCHOR (2), 2026-10-12 (RADIANT_HORIZON; cedsRichness lane DES; pre-authorised) ═══ BG-COMPOSE-PESC postDesLayersPescCompose-101226 ->
// postDesLayersAuditPescCompose-101226, tag cut ON this commit. CENSUS over this gate's paths: build.js and interfaces.js —
// lane DES's own commits 0f9713b8 (lib/layer-framework/layerRoundTrip.js: a layer verdict records the endpoint it read;
// certificate-enrichment.js: a layer token names its layer block) and 4681cf0b (self-audit: interfaces.js ForgeReport and the forger
// resultKeys declare layerReportList; build.js reads it without a silent '|| []'; forger doubles in test-build.js and test-replay.js); and test-bgNosub.js (its re-anchors, this commit). No bridge-framework source.
// ═══ RE-ANCHOR (2), 2026-10-13 (GRANITE_BEACON; cedsRichness lane UNDES; pre-authorised) ═══ BG-COMPOSE-PESC postDesLayersAuditPescCompose-101226 ->
// postUndesPescCompose-101326, tag cut ON this commit. CENSUS over this gate's paths (numstat from the old tag, 6 paths, all lane UNDES's):
// lib/vocabulary/vocabulary.js 4/19, vocabulary-definitions.js 2/13, graph-contract.js 2/2, test/test-layerBlockKind.js 17/18,
// test/test-sifEdgeVocabulary.js 6/5 (a54c85f7: the V13 structure layer's 8 edge types and 3 roles removed) and
// lib/bridge-framework/test/test-bgNosub.js 17/3 (622bf9e7: lane UNDES's first re-anchor, which this gate watches and the first
// sweep did not run). No bridge-framework source, no bridge-maker, build.js or interfaces.js.
// ═══ RE-ANCHOR, 2026-10-13 (TWILIGHT_ORBIT; cedsRichness lane QUAL; pre-authorised) ═══ BG-COMPOSE-PESC postUndesPescCompose-101326 ->
// postQualPescCompose-101326, tag cut ON this commit. Found red by the fleet at 37a43b5c (195/197; evidence/QUAL/fleet-qual37a43b5c.log,
// redFirst-bgComposePesc-qual37a43b5c.log). CENSUS over this gate's paths (numstat from the old tag, 3 paths, all lane QUAL's):
// lib/bridge-framework/evidenceRenderer.js 97/8 and bridge-framework.js 19/6 (ac3d329f, 6d0495a6, 37a43b5c: CEDS qualifiers in the
// judge card name, identical rendered cards collapsed, a collapsed pick resolving to every member) and
// lib/bridge-framework/test/test-bgQualifier.js 244/0 (21e5ca2a, 37a43b5c: the gate for it). No plugin, bridge-maker, build.js,
// interfaces.js or vocabulary change: PESC still composes through the same seam with no plugin edit.
// ═══ RE-ANCHOR, 2026-10-13 (LUNAR_PEAK; cedsRichness lane JEVQ; pre-authorised) ═══ BG-COMPOSE-PESC postQualPescCompose-101326 ->
// postJevqPescCompose-101326, tag cut ON this commit. Found red at 2f67cfae (25/26; evidence/JEVQ/redFirst-bgComposePesc-jevq2f67cfae.log).
// CENSUS over this gate's paths (numstat from the old tag, 10 paths, all lane JEVQ's: b9b42427, 46cc06d3, 163abc0a, 2f67cfae):
// lib/bridge-framework/evidenceRenderer.js 96/6, bridge-framework.js 26/3, bridgePluginContract.js 27/3, promptIdentifierScan.js 7/2,
// owningConstructDefinition.js 101/0 (new), apps/graph-builder/apps/bridge-maker/lib/jevJudgeClient.js 36/2 (the owning construct's
// definition in Jev's split question: renderer variant derivedJudgeSlotOwningDefinition, the declaration row that names its source,
// the question form in Jev's identity), and lib/bridge-framework/test/ test-bgJevQuestion.js 227/0 (new), its fixture
// fixtures/jevQuestion/oldJudgeRenderInput.json 79/0, test-bgJudgeSlot.js 22/16, test-bgJudgePredicate.js 10/5 (re-anchored literals).
// No build.js, interfaces.js or vocabulary change; the PESC plugins changed only by declaration (judgePromptVariant and
// owningConstructDefinitionSource), through the same seam.
// ═══ RE-ANCHOR, 2026-10-13 (LUNAR_PEAK; lane JEVQ, ruling COPPER_RIVER; pre-authorised) ═══ BG-COMPOSE-PESC postJevqPescCompose-101326 ->
// postJevqPerBridgePescCompose-101326, tag cut ON this commit. Found red at f0b0a274 (25/26; evidence/JEVQ/redFirst-bgComposePesc-jevqf0b0a274.log).
// CENSUS over this gate's paths (numstat from the old tag, 14 paths, all f0b0a274, the split question's form chosen per bridge and Jev's
// 499 retry): lib/bridge-framework/ bridge-framework.js 16/4, bridgePluginContract.js 33/5, evidenceRenderer.js 29/2,
// judgeClientForChoiceQuestionForm.js 47/0 (new), test/test-bgJevQuestion.js 68/12, test/test-bgJudgePredicate.js 9/10,
// test/test-bgJudgeSlot.js 13/12, test/testSupport/toyBridgeScenario.js 2/0; apps/graph-builder/interfaces.js 5/0
// (JUDGE_PROVIDER_SHAPE.modelForChoiceQuestionForm); apps/graph-builder/apps/bridge-maker/lib/ jevJudgeClient.js 67/30,
// jevOpusJudgeClient.js 16/3, llmClient.js 5/1, ollamaJudgeClient.js 4/0, debugJudge.js 4/0. The PESC plugins changed only by
// declaration (choiceQuestionFormName), through the same seam.
// ═══ RE-ANCHOR, 2026-10-20 (GARDEN_PORTAL; ctdlHub-101926 P1; pre-authorised by WORKORDER-P1 step 1) ═══ BG-COMPOSE-PESC
// postJevqPerBridgePescCompose-101326 -> postCtdlP1PescCompose-102026, tag cut ON this commit. Found red at fff92efc (25/26). CENSUS over
// this gate's declared paths: lib/vocabulary/vocabulary.js +3/-1 (STANDARD_FAMILY: CTDL, CTDLASN, CTDLQData) and lib/vocabulary/graph-contract.js
// +3/-2 (label stems Ctdl|Ctdlasn|Ctdlqdata) — commit ab85e6ef. No bridge-framework, bridge-maker, build.js or interfaces.js change.
// ═══ RE-ANCHOR (2), 2026-10-20 (GARDEN_PORTAL; ctdlHub-101926 P1; authorised by SCARLET_ARROW) ═══ BG-COMPOSE-PESC
// postCtdlP1PescCompose-102026 -> postCtdlP1bPescCompose-102026, tag cut ON this commit. Found red at c319b30e (25/26). CENSUS over this gate's
// declared paths: lib/bridge-framework/test/test-bgNosub.js +4/-1 ONLY — the comment and constant of GARDEN_PORTAL's own seamDiffEmpty
// re-anchor (2), commit ee076b35, which should have cut this tag on the same commit. No bridge-framework source, bridge-maker, build.js,
// interfaces.js or vocabulary change.
// ═══ RE-ANCHOR, 2026-10-20 (GARDEN_PORTAL; ctdlHub-101926 P2; standing authorisation, seam-gate test file) ═══ BG-COMPOSE-PESC
// postCtdlP1bPescCompose-102026 -> postCtdlP2PescCompose-102026, tag cut ON this commit. CENSUS: lib/bridge-framework/test/test-bgNosub.js
// ONLY — its seamDiffEmpty re-anchor in THIS SAME commit (both tags cut here, so neither re-anchor moves the other gate).
// ═══ RE-ANCHOR, 2026-10-20 (GARDEN_PORTAL; ctdlHub-101926 P2b; pre-authorised by WORKORDER-P2b) ═══ BG-COMPOSE-PESC
// postCtdlP2PescCompose-102026 -> postCtdlP2bPescCompose-102026, tag cut ON this commit. CENSUS: lib/vocabulary/vocabulary.js +8/-0,
// vocabulary-definitions.js +10/-0, test/test-sifEdgeVocabulary.js +4/-1 (commit 4e5c38a2: the five CTDL-family enrichment edge types),
// and lib/bridge-framework/test/test-bgNosub.js (its (ii) re-anchor in THIS commit). No bridge-framework source.
// ═══ RE-ANCHOR, 2026-10-20 (TWILIGHT_MEADOW; ctdlHub lane P3 hubFramework, ruling SCARLET_ARROW; pre-authorised) ═══ BG-COMPOSE-PESC
// postJevqPerBridgePescCompose-101326 -> postCtdlHubP3PescCompose-102026, tag cut ON this commit. Found red at a34ca338 (25/26;
// dataStores/ctdlHub_101926/p3Runs/runAllTests-p3.log). CENSUS over this gate's paths (numstat from the old tag, 4 paths, all lib/vocabulary,
// lane P3's own commits 85838bba and 6cbd320d: the hub term tier and rangeAsMeaning): vocabulary.js 38/1 (REFERENCE_TIER.TERM,
// HUB_TERM_DECOMPOSITION_SLOTS, HUB_TERM_REFERENCE_EDGE_TYPE, TERM_ADDRESS_SIGNATURE_FIELD_ORDER, nine HUB_REFERENCE_PROPERTIES),
// graph-contract.js 2/0 (five range list names in LIST_VALUED_PROPERTY_NAME_LIST), vocabulary-definitions.js 1/0 (the HAS_TERM_REFERENCE
// definition), test/test-sifEdgeVocabulary.js 4/1 (schema-view members 329 -> 334). No bridge-framework source, no plugin, bridge-maker,
// build.js or interfaces.js change: PESC still composes through the same seam with no plugin edit.
// ═══ RE-ANCHOR, 2026-10-20 (INDIGO_LOOM; ctdlHub-101926 campaign merge of ctdlHub/hubFramework into ctdlHub/campaign; ruling SCARLET_ARROW) ═══ BG-COMPOSE-PESC
// postCtdlP2bPescCompose-102026 AND postCtdlHubP3PescCompose-102026 -> postCtdlCampaignMergePescCompose-102026, tag cut ON the merge commit.
// Both comment histories above are kept, P1-P2b first. CENSUS over this gate's declared paths (numstat to the merge tree). From the P2b tag,
// lane P3's paths: lib/vocabulary/vocabulary.js 38/1, graph-contract.js 2/0, vocabulary-definitions.js 1/0, test/test-sifEdgeVocabulary.js 7/1,
// lib/bridge-framework/test/test-bgNosub.js 26/2. From the P3 tag, lanes P1-P2b's paths: vocabulary.js 11/1, graph-contract.js 3/2,
// vocabulary-definitions.js 10/0, test/test-sifEdgeVocabulary.js 7/1, lib/bridge-framework/test/test-bgNosub.js 40/3 (both lanes' re-anchor
// histories plus this merge's (ii) and seamDiffEmpty re-anchors, tags cut on the same commit). No bridge-framework source, bridge-maker,
// build.js or interfaces.js change.
// ═══ RE-ANCHOR, 2026-10-20 (INDIGO_LOOM; ctdlHub-101926 P4; ruled by SCARLET_ARROW together with seamDiffEmpty's) ═══ BG-COMPOSE-PESC
// postCtdlCampaignMergePescCompose-102026 -> postCtdlP4PescCompose-102026, tag cut ON this commit. CENSUS over this gate's declared paths
// (numstat from the old tag): lib/bridge-framework/test/test-bgNosub.js 8/1 ONLY — its seamDiffEmpty re-anchor in THIS SAME commit (both
// tags cut here, so neither re-anchor moves the other gate). lib/vocabulary/ measured unchanged since the merge (empty numstat); no
// bridge-framework source, bridge-maker, build.js or interfaces.js change.
// ═══ RE-ANCHOR (2), 2026-10-20 (INDIGO_LOOM; ctdlHub-101926 P4; ruled by SCARLET_ARROW with seamDiffEmpty's) ═══ BG-COMPOSE-PESC
// postCtdlP4PescCompose-102026 -> postCtdlP4FinisherPescCompose-102026, tag cut ON this commit. CENSUS over this gate's declared paths:
// lib/bridge-framework/test/test-bgNosub.js 8/1 ONLY — its seamDiffEmpty re-anchor in THIS SAME commit. No bridge-framework source,
// bridge-maker, build.js, interfaces.js or lib/vocabulary change.
// ═══ RE-ANCHOR, 2026-10-21 (INDIGO_LOOM; ctdlHub-101926 P5 two hubs in one build; ruled by SCARLET_ARROW once the P0-vs-P5
// regression confirmed IDENTICAL: four recipes, plain materialise-from-frozen builds, every id line equal) ═══
// BG-COMPOSE-PESC (a)'s 'zero framework change' is retired for this range because P5 is a mandated framework change.
// postCtdlP4FinisherPescCompose-102026 -> postCtdlP5PescCompose-102026, tag cut ON this commit. CENSUS (numstat over the diffed path
// list from the old tag, measured with this re-anchor in the tree; 20 paths):
//   apps/graph-builder/lib/build.js 8/0 (hubStandardName from the hub bundle)
//   lib/bridge-framework/: bridge-framework.js 11/2 (hubName to the reader; targetHub-vs-recipe refusal), bridgePluginContract.js 32/0
//     (bridgeTarget contract), graphDouble.js 10/6 and graphReader.js 16/12 (hub-scoped card reads; hub-layer exclusion),
//     graphSeamRules.js 12/1 (HUB_LAYER_LABEL_LIST; hubName required), pluginRegistry.js 10/4 (third export required)
//   lib/bridge-framework/test/: fixtures toy{Crosswalk,Derived,Standard}Plugin.js 4/1 each (bridgeTarget toyhub), test-bgBolt.js 17/8,
//     test-bgDerived.js 2/2, test-bgEts.js 1/1, test-bgMultiHub.js 205/0 (new), test-bgNosub.js 13/2 (its own re-anchor),
//     test-bgReg.js 2/2, testSupport/boltDriverDouble.js 8/1, testSupport/toyBridgeScenario.js 2/0
//   lib/vocabulary/: graph-contract.js 1/0 (mappedPropertyCountByHub row), test/test-sifEdgeVocabulary.js 3/1 (339 -> 340)
// Every plugin's bridgeDeclaration bytes are UNCHANGED (bridgeTarget is a sibling export), so declarationDigest does not move;
// frameworkFingerprint does, so any later rebridge re-keys bridge blocks with identical decisions (expected; recorded for P8).
// ═══ RE-ANCHOR (2), 2026-10-21 (INDIGO_LOOM; ctdlHub-101926 P5) ═══ postCtdlP5PescCompose-102026 -> postCtdlP5PescComposeB-102026, tag
// cut ON this commit. CENSUS (diffed path list, numstat from the old tag): lib/bridge-framework/test/test-bgNosub.js ONLY, its (iii)
// re-anchor (the constant and its comment), forced by G-SEAM-UNTOUCHED's re-anchor 79e7c6fa. No framework source moved.
// ═══ RE-ANCHOR, 2026-10-21 (VELVET_CHORUS; spend ledger lane R1, after R0; GO SCARLET_ARROW) ═══ BG-COMPOSE-PESC postHubNeutralR0PescCompose-102126
// -> postSpendLedgerR1OnMainPescCompose-102126, tag cut ON this commit. CENSUS over this gate's paths (numstat from R0's tag; all R1's): bridge-maker/lib
// debugJudge.js, jevJudgeClient.js, jevOpusJudgeClient.js, llmClient.js, ollamaJudgeClient.js (each lists its paid calls); interfaces.js (forger
// resultKeys; rerank resultKeys gains spendCallList); build.js; lib/bridge-framework/ bridge-framework.js (judgeSpend's money members, the pricer to
// judgeOne) and judgeComponent.js (per-attempt spend records, the cache sidecar's filling spend); tests test-bgSpend.js and
// testSupport/capturedSpendLedgerDelta.js (new), toyBridgeScenario.js, test-bgFanoutConsumers.js, test-bgJudgeConfig.js, test-bgJudgePredicate.js,
// and test-bgNosub.js (its re-anchors, this commit). No vocabulary change; no PESC plugin edit.
// ═══ RE-ANCHOR, 2026-10-21 (VELVET_CHORUS; R5 shared forge and build surfaces, on main with R2 380dc986) ═══ BG-COMPOSE-PESC
// postHubNeutralR2PescCompose-102126 -> postSharedSurfacesR5OnR2PescCompose-102126, tag cut ON this commit. CENSUS over this gate's paths
// (numstat from R2's tag; all R5's): build.js 56/112 (the declared fidelity gate, hub-named reports); interfaces.js 3/2 (comments: the bundle
// factory's anchor map, HAS_<HUB>_*); lib/vocabulary/ vocabulary-definitions.js 2/5 and test/testSupport/pureProxyFingerprintProbe.js 1/1 (as
// (ii)); and test-bgNosub.js (its re-anchors, this commit). No lib/bridge-framework source, no bridge-maker, no PESC plugin edit:
// frameworkFingerprint unchanged by R5.
// ═══ RE-ANCHOR, 2026-10-21 (TWILIGHT_HAVEN, successor of VELVET_CHORUS; R5 full-suite reds; GO BRONZE_CROWN) ═══ BG-COMPOSE-PESC
// postSharedSurfacesR5OnR2PescCompose-102126 -> postSharedSurfacesR5FixPescCompose-102126, tag cut ON this commit. CENSUS over this gate's paths
// (numstat from the OnR2 tag): test-bgNosub.js 8/2 ONLY (its seamDiffEmpty and (iii) re-anchors, this commit). No framework source, no PESC plugin.
// ═══ RE-ANCHOR, 2026-10-21 (DAWN_STREAM, successor of SCARLET_STREAM; R3 compose and migrate, on main R5 faf72944; PRE-AUTHORISED by
// BRONZE_CROWN) ═══ BG-COMPOSE-PESC postSharedSurfacesR5FixPescCompose-102126 -> postHubNeutralR3ComposePescCompose-102126, tag cut ON
// this commit. CENSUS over this gate's paths (numstat from R5's tag, measured after merge a06df1e8; every line R3's by git log):
// bridge-maker bridgeMaker.js 5/1 (--bridgingOverlayDirPath), lib/evidenceContracts.js 12/6 (hub identifier names supplied); lib/bridge-
// framework/ bridgeComposer.js 138/0 and standardBridgingContract.js 199/0 (new), pluginRegistry.js 163/15 (composed discovery, the
// overlay seam), bridgePluginContract.js 15/8 and evidenceRenderer.js 15/9 (never-rendered = hub-neutral list + blinding), bridge-
// framework.js 1/1; tests test-bridgeComposer.js 232/0 (new), testSupport/shippedBridge.js 25/0 (new), toyBridgeScenario.js 24/3,
// test-bgDecl 12/10, bgJevQuestion 19/17, bgSubjectDiscriminator 8/6, bgReg 5/3, bgDerived 4/4, bgQualifier 2/1, bgJudgeSlot 2/1,
// bgJudgeConfig 1/1, bgPromptScan 1/1, bgSiblingDeclarations 1/1. No build.js, interfaces.js or lib/vocabulary/ change. Every composed
// declarationDigest equals the plugin's (test-bridgeComposer (a)); frameworkFingerprint MOVES (R3 edits framework source).
// ═══ RE-ANCHOR, 2026-10-21 (DAWN_STREAM; R4 hub-declared judge wording; BRONZE_CROWN condition (e): ONE coupled re-anchor for
// interfaces.js) ═══ BG-COMPOSE-PESC postHubNeutralR3ComposePescCompose-102126 -> postHubNeutralR4JudgeWordingPescCompose-102126, tag
// cut ON this commit. CENSUS over this gate's paths (numstat from R3's tag; all R4's, commits 958be236 and b76e450d):
// interfaces.js 4/2 (rerank argKeys + toolCandidateNoun); bridge-maker/lib selectCandidateSchema.js 46/16 (the noun-taking renders),
// llmClient.js 11/4, ollamaJudgeClient.js 9/3, debugJudge.js 9/3, jevJudgeClient.js 8/2 (read and refuse the noun); lib/bridge-framework/
// bridgePluginContract.js 13/0 (bridgeTarget.judgeWording), bridge-framework.js 5/3, judgeConfigRecord.js 5/4, promptIdentifierScan.js
// 5/4, pluginRegistry.js 4/2, bridgeComposer.js 2/1, judgeComponent.js 1/1; test fixtures toyCrosswalk/toyDerived/toyStandard and
// pescLdFixture 2/1 each (judgeWording); tests test-judgeWording.js 153/0 (new), bgJudgeConfig 5/5, bgJudgePredicate 7/7, bgJudgeSlot
// 7/7, bgPromptScan 4/3 (twin re-anchors), bgJevQuestion 2/2 (the scan's question carries the noun, this commit). No build.js, no lib/vocabulary/, no PESC plugin. declarationDigest unchanged (P-a1);
// frameworkFingerprint moves; every CEDS cache key unchanged (P-b option (i): 0 re-keyed).
// ═══ RE-ANCHOR, 2026-10-22 (CRYSTAL_RIVER; R7 sweep; mandate of BRONZE_CROWN's R7 brief) ═══ BG-COMPOSE-PESC
// postHubNeutralR4JudgeWordingPescCompose-102126 -> postHubNeutralR7SweepPescCompose-102226, tag cut ON this commit. CENSUS over this gate's
// paths (numstat from R4's tag; R7's only): build.js 1/1 (graph-only replay text, commit 8ec5c662); lib/bridge-framework/
// promptIdentifierScan.js 2/2 (header comment: the scan names the target hub's identifiers; 8ec5c662); test/test-bgNosub.js (its three
// re-anchors, this commit). No logic. frameworkFingerprint moves (a lib/bridge-framework comment); declarationDigest and every cache key do not.
// ═══ RE-ANCHOR, 2026-10-22 (IVORY_TRAIL; zeroBacklog lane C, the declared-identity framework commit; AUTHORISED by BRONZE_CROWN, IMCS
// f5647419) ═══ BG-COMPOSE-PESC postHubNeutralR7SweepPescCompose-102226 -> zbCDeclaredIdentityPescCompose-102226, tag cut ON this commit.
// CENSUS over this gate's paths (numstat from R7's tag; all commit 41d46003): lib/bridge-framework/ bridge-framework.js 34/3 (the termIriIndex
// pool maps subject keys through the hub's rules; counts.outOfHubScopeList), bridgePluginContract.js 23/5 (declaredIdentity requires
// declaredTargetRuleList; row member declaredTargetRuleKindList), bridgeComposer.js 2/0 (suffix DeclaredIdentity); test fixture
// pescLdFixtureCtdlDeclaredIdentityPlugin.js 6/0 (the CTDL rule) and test-bgDeclaredIdentity.js 106/5 (conjuncts h-k, twins h, i). No PESC
// plugin, no build.js, interfaces.js, bridge-maker or lib/vocabulary/ change. declarationDigest unchanged (P-a1 16/16); frameworkFingerprint
// moves; every CEDS cache key unchanged (P-b 0 re-keyed).
// ═══ RE-ANCHOR (2), 2026-10-22 (IVORY_TRAIL; same authorisation) ═══ BG-COMPOSE-PESC zbCDeclaredIdentityPescCompose-102226 ->
// zbCDeclaredIdentityPescComposeB-102226, tag cut ON this commit. CENSUS (numstat from the first tag): lib/bridge-framework/bridge-framework.js
// 2/1 ONLY (the self-audit's one-pass term-card index). No other framework path.
// ═══ RE-ANCHOR, 2026-10-22 (INDIGO_COMPASS; zeroBacklog lane D, D0 the graph-contract commit; ruled by BRONZE_CROWN) ═══ BG-COMPOSE-PESC
// zbCDeclaredIdentityPescComposeB-102226 -> postZeroBacklogD0PescCompose-102226, tag cut ON this commit. CENSUS over this gate's paths
// (numstat from lane C's tag): lib/vocabulary/graph-contract.js 14/1, vocabulary.js 3/1, test/test-graphContract.js 4/1, test/
// test-sifEdgeVocabulary.js 4/1 (as (ii)); and
// lib/bridge-framework/test/test-bgNosub.js (its three re-anchors, this commit). No bridge-framework or bridge-maker source:
// frameworkFingerprint does not move; declarationDigest and every cache key do not.
// ═══ RE-ANCHOR, 2026-10-22 (IVORY_TRAIL; zeroBacklog lane C3 framework commit, rebased onto D0; AUTHORISED by BRONZE_CROWN, IMCS 68be4a40)
// ═══ BG-COMPOSE-PESC postZeroBacklogD0PescCompose-102226 -> zbCTemplateRulesOnD0PescCompose-102226, tag cut ON this commit. CENSUS (numstat
// from D0's tag; all of this branch's commit before this one): lib/bridge-framework/ bridgeComposer.js (the pair-row rule-kind filter),
// standardBridgingContract.js (DECLARED_TARGET_RULE_KIND_FILTER_BY_PAIR_VALUE), test/test-bridgeComposer.js (section i). No PESC plugin,
// build.js, interfaces.js, bridge-maker or lib/vocabulary/ change; no existing pair row uses the new value (declarationDigest unchanged);
// frameworkFingerprint moves.
// ═══ RE-ANCHOR, 2026-10-22 (INDIGO_COMPASS; zeroBacklog lane D, the D2 range; ruled by BRONZE_CROWN) ═══ BG-COMPOSE-PESC
// zbCTemplateRulesOnD0PescCompose-102226 -> postZeroBacklogD2PescCompose-102226, tag cut ON this commit. CENSUS over this gate's paths (numstat
// from lane C's tag): lib/bridge-framework/bridgePluginContract.js 3/3 (D2-5: unknownKey -> unknownBridgeTargetPropertyName, a name only) and
// lib/bridge-framework/test/test-judgeWording.js 31/0 (D2-6: Jev's missing-noun refusal, twinned). No logic: frameworkFingerprint MOVES
// (bridgePluginContract.js is in its scope); declarationDigest and every cache key do not. The D2 range moved no other seam: G-SEAM,
// bgNosub (ii), (iii) and seamDiffEmpty read EMPTY from their D0 tags (measured), so their constants stay.
// ═══ RE-ANCHOR, 2026-10-22 (INDIGO_COMPASS; zeroBacklog lane D, D3-6 the old SIF forge retired 2b4580bb; ruled by BRONZE_CROWN) ═══ BG-COMPOSE-PESC
// postZeroBacklogD2PescCompose-102226 -> postZeroBacklogD3PescCompose-102226, tag cut ON this commit. CENSUS over this gate's paths
// (numstat from the D2 tag): apps/graph-builder/interfaces.js 2/2 (JSDoc: the bundle factory's retired dep), lib/bridge-framework/test/
// test-bgJudgeSlot.js 20/17 (sifCedsStandardPlugin off the shipped list; the (f) twin moved to the 'declared' row; each row's label
// now names the bridging file that composes it, IVORY_SPIRE's note, this commit), lib/vocabulary/test/
// test-sifVocabularyInvariance.js 2/1 and testSupport/pureProxyFingerprintProbe.js 1/1; test/test-bgNosub.js (its two re-anchors, this
// commit). No bridge-framework or bridge-maker source: frameworkFingerprint does not move.
// ═══ RE-ANCHOR, 2026-10-22 (INDIGO_COMPASS; zeroBacklog lane D, D3-7 and the D3-6 followers; ruled by BRONZE_CROWN) ═══ BG-COMPOSE-PESC
// postZeroBacklogD3PescCompose-102226 -> postZeroBacklogD3bPescCompose-102226, tag cut ON this commit. CENSUS over this gate's paths
// (numstat from the D3 tag): lib/vocabulary/vocabulary-definitions.js 3/1 (D3-7), lib/bridge-framework/test/test-bridgeComposer.js 4/2,
// test-hubBridging.js 4/1, test-bgSubjectDiscriminator.js 1/1 (sifCedsStandardPlugin retired by name), and test/test-bgNosub.js (its two
// re-anchors, this commit). No bridge-framework or bridge-maker source: frameworkFingerprint does not move.
// ═══ RE-ANCHOR, 2026-10-22 (PEARL_CIPHER; zeroBacklog lane A, P9, BRONZE_CROWN go) ═══ P1_BASELINE_COMMIT postZeroBacklogD3bPescCompose-102226 ->
// postZbATermTierPescCompose-102226, tag cut ON this commit. CENSUS over this gate's paths (numstat from that tag): lib/bridge-framework/test/test-bgNosub.js ONLY (lane A's own seamDiffEmpty re-anchor, the same commit). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-23 (SILENT_TRAIL; zeroBacklog lane B, on main 768a9477; ruled by BRONZE_CROWN: a lane re-anchors its own seam move) ═══
// BG-COMPOSE-PESC (a) postZbATermTierPescCompose-102226 -> postZbB2PescCompose-102226. CENSUS (numstat, lane B's only): B2 renderedProseIdentifierRule.js 54/0 (new),
// evidenceRenderer.js 29/11, bridge-framework.js 5/1, bridgePluginContract.js 7/0, hubBridgingContract.js 5/0, bridgeComposer.js 4/0,
// test-renderedProseIdentifierRule.js 160/0 (new), test-bgDerived.js 2/2; B3 build.js 46/2, test-bridgeComposer.js 13/3, test-bgJudgeSlot.js 7/0,
// test-bgDecl.js 3/1, test-hubBridging.js 2/1. No PESC plugin, no bridge-maker file. frameworkFingerprint moves (B3's rebridge re-keys).
// ═══ RE-ANCHOR, 2026-10-23 (IVORY_TRAIL; zeroBacklog lane C, C3, on main 3657652b; BRONZE_CROWN's grant for the C3 gate commit; rebased over
// lane B's re-anchor) ═══ P1_BASELINE_COMMIT postZbB2PescCompose-102226 -> zbCPescLdOnBPescCompose-102326, tag cut ON this commit. CENSUS over
// this gate's paths (numstat from that tag): lib/bridge-framework/test/test-bridgeComposer.js 25/3 (ADDED_SINCE_R3_START, RE_KEYED_SINCE_R3_START,
// beside lane B's B3 list), test-hubBridging.js 35/4 (each declared plugin's rules = its hub's list filtered by its own pair value), and
// test/test-bgNosub.js (its seamDiffEmpty re-anchor, this commit). No bridge-framework or bridge-maker source: frameworkFingerprint does not move.
// ═══ RE-ANCHOR, 2026-10-23 (IVORY_TRAIL; zeroBacklog lane C, the rebase onto main da8c240f) ═══ P1_BASELINE_COMMIT zbCPescLdOnBPescCompose-102326 ->
// zbCPescLdOnMainPescCompose-102326, tag cut ON this commit. CENSUS over this gate's paths (numstat from that tag): lib/bridge-framework/test/
// test-bgJudgeSlot.js 5/0 (the two PESC_LD rows of its shipped roster, granted by BRONZE_CROWN) and test/test-bgNosub.js (its re-anchor, this
// commit). The previous tag also no longer names an ancestor after the rebase. No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-23 (SILENT_TRAIL; zeroBacklog lane B (C), the frozen-block size fix, on main 46ca9a68; ruled by BRONZE_CROWN) ═══
// BG-COMPOSE-PESC (a) zbCPescLdOnMainPescCompose-102326 -> postZbBSizeFixPescCompose-102326. CENSUS (numstat): lib/bridge-framework/
// candidateRetrievalMethodRegistry.js 49/5 (per-record retrievalHitList; paths name their hit by index; expandedRetrievalPathListFor),
// test/test-retrievalHitList.js 97/0 (new), test/test-bgDerived.js 1/1 (a twin's find-text). No PESC plugin, no bridge-maker file.
// ═══ RE-ANCHOR, 2026-10-23 (SILENT_TRAIL; zeroBacklog lane B, the pair-row judgmentPartition, on main c1da0eb3; ruled by BRONZE_CROWN) ═══
// BG-COMPOSE-PESC (a) postZbBSizeFixPescCompose-102326 -> postZbBPairPartitionPescCompose-102326. CENSUS (numstat): lib/bridge-framework/
// standardBridgingContract.js 26/4 (the optional pair-row key and its kind checker), bridgeComposer.js 10/0 (applies it),
// test/test-pairRowJudgmentPartition.js 83/0 (new). No PESC plugin, no bridge-maker file.
// ═══ RE-ANCHOR, 2026-10-23 (IVORY_TRAIL; zeroBacklog lane C4, on main 8de530ea; BRONZE_CROWN's grant) ═══ P1_BASELINE_COMMIT
// postZbBPairPartitionPescCompose-102326 -> zbCPescLdC4PescCompose-102326c, tag cut ON this commit. CENSUS over this gate's paths (numstat from that
// tag): lib/bridge-framework/test/test-bgDecl.js 3/1, test-bgJudgeSlot.js 6/0, test-bridgeComposer.js 5/0, test-hubBridging.js 36/3 (the four
// judged PESC_LD bridges named in the four roster tests, granted) and test/test-bgNosub.js (its re-anchor, this commit). No bridge-framework or
// bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-23 (PEARL_CIPHER; zeroBacklog lane A2 rebased onto main e8ac4537, the controlled re-key batch; BRONZE_CROWN rulings Q1-Q5) ═══ P1_BASELINE_COMMIT
// zbCPescLdC4PescCompose-102326c -> postZbA2rPescCompose-102326, tag cut ON this commit. CENSUS over this gate's paths: lib/vocabulary/test/test-sifVocabularyInvariance.js 9/3 (the three G0 proxy
// literals re-pinned, a ruled base move) and lib/bridge-framework/test/test-bgNosub.js (its two re-anchors, this commit). No bridge-framework or bridge-maker source: frameworkFingerprint does not move.
// ═══ RE-ANCHOR, 2026-10-23 (PEARL_CIPHER; zeroBacklog lane A2-5 follow-up, BRONZE_CROWN grant) ═══ P1_BASELINE_COMMIT
// postZbA2rPescCompose-102326 -> postZbA2rPartitionTestPescCompose-102326, tag cut ON this commit. CENSUS over this gate's paths: lib/bridge-framework/test/test-pairRowJudgmentPartition.js 21/7
// (its fixture re-based on A2-5's state: the partition on the ceds row). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-23 (BRONZE_CROWN; zeroBacklog known-broken follow-up) ═══ P1_BASELINE_COMMIT
// postZbA2rPartitionTestPescCompose-102326 -> postZbHarnessPescCompose-102326, tag cut ON this commit. CENSUS over this gate's paths:
// lib/bridge-framework/test/testSupport/toyBridgeScenario.js 6/3 (c40c8a73: the default hangGuardMs 4000 -> 60000 and its comment). A test
// harness constant only; lib/bridge-framework/test is outside FINGERPRINT_ROOT_LIST, so frameworkFingerprint does not move. No
// bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-23 (AZURE_MARBLE; nextStandards-102326 K0, BRONZE_CROWN grant) ═══ P1_BASELINE_COMMIT
// postZbHarnessPescCompose-102326 -> postNsK0PescCompose-102326, tag cut ON this commit. CENSUS over this gate's paths: lib/vocabulary/vocabulary.js
// 4/1 (STANDARD_FAMILY gains OPENBADGES and JEDX, wave 1's one vocabulary move) and lib/vocabulary/graph-contract.js 5/3 (the standardFamily
// meaning text names both; minItems joins INTEGER_VALUED_PROPERTY_NAME_LIST; PRODUCER_LOCAL_LABEL_PATTERN gains the OpenBadges and Jedx stems).
// No bridge-framework or bridge-maker source; the proxy fingerprints of all 16 existing forges are unchanged (laneA/k0/proxyBefore/After).
// ═══ RE-ANCHOR AGAIN, 2026-10-23 (AZURE_MARBLE; BRONZE_CROWN's grant) ═══ postNsK0PescCompose-102326 -> postNsK0bPescCompose-102326, tag cut
// ON this commit. CENSUS over this gate's paths from the previous tag: lib/vocabulary/test/test-sifEdgeVocabulary.js (schema view 343 -> 344) only.
// ═══ RE-ANCHOR, 2026-10-23 (AZURE_MARBLE; nextStandards-102326 A2; BRONZE_CROWN's grant) ═══ postNsK0bPescCompose-102326 -> postNsAPescCompose-102326,
// tag cut ON this commit. CENSUS over this gate's paths: the four roster tests' lane-A rows only (lib/bridge-framework/test/test-bgDecl.js 5/2,
// test-bgJudgeSlot.js 4/0, test-bridgeComposer.js 6/0, test-hubBridging.js 5/2). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (SILVER_SPIRE; nextStandards-102326 B2; BRONZE_CROWN's pre-grant, IMCS 03:16Z) ═══ postNsAPescCompose-102326 -> postNsBPescCompose-102326,
// tag cut ON this commit. CENSUS over this gate's paths: the four roster tests' lane-B rows only (lib/bridge-framework/test/test-bgDecl.js 5/2,
// test-bgJudgeSlot.js 4/0, test-bridgeComposer.js 6/0, test-hubBridging.js 5/2). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (STEEL_MIRROR; nextStandards-102326 lane C0; pre-granted by BRONZE_CROWN) ═══ postNsBPescCompose-102326 -> postNsCPescCompose-102326,
// tag cut ON this commit. CENSUS over this gate's paths: lib/vocabulary/graph-contract.js 2/2 and lib/vocabulary/vocabulary.js 3/1 (the LIF
// vocabulary move). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (STEEL_MIRROR; nextStandards-102326 C2; the lane's own roster rows) ═══ postNsCPescCompose-102326 ->
// postNsC2PescCompose-102326, tag cut ON this commit. CENSUS over this gate's paths: the four roster tests' lane-C rows only
// (lib/bridge-framework/test/test-bgDecl.js 5/2, test-bgJudgeSlot.js 3/0, test-bridgeComposer.js 6/0, test-hubBridging.js 5/2). No
// bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (STEEL_MIRROR; nextStandards-102326 C2 option A, the lane's own roster digests) ═══ postNsC2PescCompose-102326 ->
// postNsC2bPescCompose-102326, tag cut ON this commit. CENSUS over this gate's paths: lib/bridge-framework/test/test-bridgeComposer.js 2/2
// (the two LIF declaration digests, moved by the facet's scope file). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (STEEL_MIRROR; nextStandards-102326 C1 follow-up) ═══ postNsC2bPescCompose-102326 -> postNsC2cPescCompose-102326,
// tag cut ON this commit. CENSUS over this gate's paths: lib/bridge-framework/test/test-bgNosub.js 4/1 (the seamDiffEmpty re-anchor for the
// granted test-forger fixture rename, 4fb20141). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (SUNSET_SIGNAL; nextStandards-102326 W2.2) ═══ postNsC2cPescCompose-102326 -> postW1PescCompose-102426, tag cut
// ON this commit. CENSUS over this gate's paths: lib/bridge-framework/test/test-bgNosub.js 4/1 (the seamDiffEmpty re-anchor for the
// test-provisionPortRace fix, in this same commit). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (QUIET_GATE; nextStandards-102326 wave 2 lane D0; pre-granted by BRONZE_CROWN) ═══ postW1PescCompose-102426 ->
// postNsV2PescCompose-102426, tag cut ON this commit. CENSUS over this gate's paths: lib/vocabulary/graph-contract.js 3/2 and
// lib/vocabulary/vocabulary.js 4/1 (the wave-2 vocabulary move). No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (STEEL_BRIDGE; mappingLayers-102326 ML1, granted by BRONZE_CROWN at merge) ═══ postNsV2PescCompose-102426 ->
// postMl1PescCompose-102426, tag cut ON this commit. CENSUS over this gate's paths (numstat from the wave-2 D0 tag): lib/bridge-framework/
// materialiser.js 32/2 (the one property, assertionId, refused by name before any write when it cannot be computed), lib/bridge-framework/
// sssomExporter.js 98/8 (record_id, sssom_version 1.1, the NoTermFound rows, the curated/imported set-slot rows, the census fix), lib/bridge-
// framework/test/test-bgFanoutConsumers.js 38/12, test-bgMaterialiseFanout.js 6/2, test-bgP7.js 6/3 (the granted ML1-shape oracle edits),
// test-bgNosub.js (the (ii) re-anchor, in this same commit), lib/vocabulary/ 38/5 (the ML1 vocabulary commit; census in test-bgNosub's (ii)
// block). No bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-24 (HIDDEN_EMBER; nextStandards wave 2 lane E2; the roster-row re-anchor the work order pre-grants) ═══
// postMl1PescCompose-102426 -> postNsV2EPescCompose-102426, tag cut ON this commit. CENSUS over this gate's paths: lane E's ADDED roster tables
// in lib/bridge-framework/test/ (test-bgDecl.js 5/2, test-bgJudgeSlot.js 3/0, test-bridgeComposer.js 6/0, test-hubBridging.js 5/2). No
// bridge-framework or bridge-maker source, no vocabulary file.
// ═══ RE-ANCHOR, 2026-10-24 (RUBY_PORTAL; nextStandards wave 2 lane G2; the roster-row re-anchor the work order pre-grants) ═══
// postNsV2EPescCompose-102426 -> postNsV2GPescCompose-102426, tag cut ON this commit. CENSUS over this gate's paths: lane G's ADDED roster tables
// in lib/bridge-framework/test/ (test-bgDecl.js 5/2, test-bgJudgeSlot.js 7/0, test-bridgeComposer.js 7/0, test-hubBridging.js 3/1). No
// bridge-framework or bridge-maker source, no vocabulary file.
// ═══ RE-ANCHOR, 2026-10-24 (OCEAN_SPIRE; nextStandards wave 2 lane F2; the work order's mandate) ═══ postNsV2GPescCompose-102426 ->
// postNsV2FbPescCompose-102426, tag cut ON this commit. CENSUS over this gate's paths: lane F's ADDED roster tables only,
// lib/bridge-framework/test/test-bgDecl.js 5/2, test-bgJudgeSlot.js 3/0, test-bridgeComposer.js 6/0, test-hubBridging.js 5/2, and
// test-bgNosub.js (this commit's own seamDiffEmpty re-anchor). No bridge-framework, bridge-maker, build or vocabulary source.
// Observed red at 7c967fb4 before this commit (25/26).
// ═══ RE-ANCHOR, 2026-10-24 (QUIET_GATE; nextStandards-102326 wave 2 D1-D2, the lane's own new rows; the last merger, after lanes E, G and F) ═══
// postNsV2FbPescCompose-102426 -> postNsD2ePescCompose-102426, tag cut ON this commit. CENSUS over this gate's paths: lib/bridge-framework/test/
// test-bgNosub.js 6/1 (the D1 seamDiffEmpty re-anchor for the new CLR forge files) and lane D's ADDED roster rows: test-bridgeComposer.js 6/0,
// test-hubBridging.js 5/2, test-bgJudgeSlot.js 3/0, test-bgDecl.js 5/2. No bridge-framework or bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-25 (INDIGO_GARDEN; nextStandards-102326 wave-3 ASSEMBLY W3A, the ONE re-anchor of the wave, pre-granted by
// BRONZE_CROWN in WORKORDER-assembly-wave3-102526) ═══ postNsD2ePescCompose-102426 -> postW3PescCompose-102526, tag cut ON this commit.
// Observed RED first on the integrated head e2e341e2 (25/26). CENSUS over this gate's paths (numstat from the D2e tag): both lanes' ADDED
// roster tables, merged keep-both, lib/bridge-framework/test/test-bgDecl.js 8/2, test-bgJudgeSlot.js 7/0, test-bridgeComposer.js 17/0,
// test-hubBridging.js 8/2; lane H's vocabulary commit (landed once) lib/vocabulary/graph-contract.js 3/2, vocabulary.js 5/1; and
// lib/bridge-framework/test/test-bgNosub.js (this commit's own seam re-anchors). Exactly the paths lanes H and I reported. No bridge-framework or
// bridge-maker source.
// ═══ RE-ANCHOR, 2026-10-25 (VELVET_RIDGE; build-store economy, pre-granted by BRONZE_CROWN after review: the lane's own file) ═══
// postW3PescCompose-102526 -> postEcPescCompose-102526, tag cut ON this commit. Observed RED first at ec/economy 755f7725 (25/26).
// CENSUS over this gate's paths (numstat from the W3 tag): lib/bridge-framework/test/test-bgNosub.js 12/2 ONLY (EC's seam re-anchor at
// 5cc6a0cb: PHASE3_ANCHOR_TAG and PHASE0_ANCHOR_TAG moved for EC1's replayManager.js move). No bridge-framework, bridge-maker, build,
// interfaces or vocabulary source.
// ═══ RE-ANCHOR, 2026-10-25 (MYSTIC_DREAM; mappingLayers-102326 ML3, the lane's own file, granted in WORKORDER-ML3) ═══
// postEcPescCompose-102526 -> postMl3PescCompose-102526, tag cut ON this commit. Observed RED first at ml/m3-sssom 169ab7ee (25/26).
// CENSUS over this gate's paths (numstat from the EC tag): lib/bridge-framework/sssomExporter.js 123/117 ONLY (ML3-a: blockRowsFor, a PURE
// extraction of the per-block export's row builder so the layer-version renderer shares it; the per-block export is byte-identical, and
// test-bgP7 44/44, test-bgFanoutConsumers 40/40 with their oracles unchanged). No materialiser, bridge-maker, build, interfaces or vocabulary source.
// ═══ RE-ANCHOR, 2026-10-30 (RADIANT_HAVEN; useCaseForge-102926, the ONE seam re-anchor of the use-case forge at the end of Phase 2a, granted by
// SHADOW_MEADOW 2026-10-29) ═══ postMl3PescCompose-102526 -> postUcPescCompose-102926, tag cut ON this commit. Observed RED first on uc/build
// ae711375. CENSUS over this gate's paths (numstat from the ML3 tag): the use-case vocabulary, lib/vocabulary/vocabulary.js 85/3,
// vocabulary-definitions.js 44/0, graph-contract.js 17/2, test/test-useCaseVocabulary.js 158/0 (NEW), test/test-sifEdgeVocabulary.js 4/1; the
// three roster tables the two use-case declared plugins join, lib/bridge-framework/test/test-bridgeComposer.js 6/0, test-hubBridging.js 3/1,
// test-bgJudgeSlot.js 5/0; and lib/bridge-framework/test/test-bgNosub.js (this commit's own seam re-anchors). No bridge-framework, bridge-maker,
// build or interfaces source.
// ═══ RE-ANCHOR B, 2026-10-30 (RADIANT_HAVEN; useCaseForge-102926, the follow-on of test-bgNosub's re-anchor B) ═══ postUcPescCompose-102926 ->
// postUcPescComposeB-102926, tag cut ON this commit. Observed RED first at fb983131. CENSUS over this gate's paths (numstat from the postUc tag):
// lib/bridge-framework/test/test-bgNosub.js 6/1 ONLY (its PHASE3_ANCHOR_TAG correction B). No bridge-framework, bridge-maker, build, interfaces
// or vocabulary source.
// ═══ RE-ANCHOR, 2026-11-22 (SINCERE_STATUETTE; deep review 2026-11-21 fix merges, granted by TQ: "merge all the way to a single, tested main") ═══
// postUcPescComposeB-102926 -> postDeepReviewPescCompose-112226, tag cut ON this commit. This gate was already RED on main 76561f24 (25/26), by the
// rosettaMeaning judge work merged without a re-anchor; this re-anchor sanctions that too. CENSUS over this gate's paths (numstat from the postUcB
// tag): apps/graph-builder/apps/bridge-maker/lib/llmClient.js 150/77 (callForcedTool), lib/bridge-framework/bridgePluginContract.js 1/1,
// evidenceRenderer.js 53/1, rosettaMeaningPromptText.json 12/0 (NEW), test/test-rosettaMeaningVariant.js 128/0 (NEW) (feat/rosettaMeaningPrompt);
// apps/graph-builder/lib/build.js 92/29 (deep review Builds 2 and 13).
// ═══ RE-ANCHOR, 2026-11-30 (STAID_INKWELL; odite P1, the SCD forge, granted by TQ 2026-11-30, Q13) ═══ postDeepReviewPescCompose-112226 ->
// postOditeP1PescCompose-113026, tag cut ON this commit. Observed RED first by the full suite on odite/p1 80d8e934 and 114441d0. CENSUS over this
// gate's paths (numstat from the postDeepReview tag): lib/vocabulary/graph-contract.js 3/1 (stem Scd), lib/vocabulary/vocabulary.js 2/1
// (STANDARD_FAMILY.SCD); and lib/bridge-framework/test/test-bgNosub.js (this commit's own seam re-anchors). No bridge-framework, bridge-maker,
// build or interfaces source.
// ═══ RE-ANCHOR, 2026-11-30 (STAID_HYACINTH; guardFixes merges F-1, F-3, F-10, F-45, granted by TQ 2026-11-30, Q10) ═══ postOditeP1PescCompose-113026 ->
// postGuardFixesPescCompose-113026, tag cut ON this commit. Observed RED first by the full suite on guardFixes/integration b365cb27 and again after
// the odite merge 0c178c54 (25/26). CENSUS over this gate's paths (numstat from the postOditeP1 tag): apps/graph-builder/lib/build.js 114/3 (Builds 1 and
// 22); lib/bridge-framework/bridge-framework.js 168/40, bridgePluginContract.js 5/0, decisionBlock.js 5/1, judgedBaseRecord.js 51/0 (NEW),
// replayDigestComparison.js 63/0 (NEW), test/test-bgJudgedBaseIds.js 182/0 (NEW), test/test-bgReplayDigests.js 265/0 (NEW) (Build 22, F-45: replay
// checks the digests and the base blocks it judged). No bridge-maker, interfaces or vocabulary source. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-01 (STAID_HYACINTH; guardFixes merges F-4 and F-9, granted by TQ 2026-12-01, Q11) ═══ postGuardFixesPescCompose-113026 ->
// postGuardFixes2PescCompose-120126, tag cut ON this commit. Observed RED first on guardFixes/integration2 07704898 (25/26). CENSUS over this
// gate's paths (numstat from the postGuardFixes tag): apps/graph-builder/lib/build.js 74/1; lib/bridge-framework/bridge-framework.js 233/91,
// judgeComponent.js 149/26, test/test-bgJudgeConfig.js 2/1, test/test-bgJudgeSummary.js 2/2, test/test-bgReplay.js 14/9,
// test/test-judgeCacheCardChange.js 326/0 (NEW) (Build 3, F-4: the judgment cache survives a card change); lib/bridge-framework/promptIdentifierScan.js
// 61/20 and test/test-promptScanIdentifierForms.js 110/0 (NEW) (Build 4, F-9: the blinding rule lives in the scanner, the list is derived from the
// forged CEDS graph); and lib/bridge-framework/test/test-bgNosub.js (this commit's own seam re-anchor). No bridge-maker, interfaces or vocabulary
// source. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-02 (STAID_INKWELL; odite DR, CITATION pairings beside hub pairings, granted by TQ 2026-12-02, Q29; it supersedes the
// Q21, Q23 and Q27 re-anchors, all dropped from the branch; their local tags postOditeDrPescCompose-120126, postOditeDrCitationPescCompose-120126,
// postOditeDrRebasedPescCompose-120126 and postOditeDrFinalPescCompose-120126 stay on the superseded commits, untouched) ═══
// postGuardFixes2PescCompose-120126 -> postOditeDrCitationsPescCompose-120226, tag cut ON this commit. Observed RED first at 2dce4417 (25/26).
// CENSUS over this gate's paths (numstat from the postGuardFixes2 tag): lib/bridge-framework/bridge-framework.js 24/1 (the run's pairing-kind gate;
// the null-guarded judge noun, gate 4; the declared no-SSSOM call for a citation, gate 5), bridgeComposer.js 33/0 (composeCitationOne),
// bridgePluginContract.js 43/0 (pairingKind 'citation', pairingKindRunRefusal), pluginRegistry.js 4/0 (bridgeTarget and declaration agree),
// sssomExporter.js 19/1 (writeSssomAbsence, gate 5), standardBridgingContract.js 54/3 (pairByCitationToken); test/test-bridgeCitationPairing.js 285/0
// (NEW), and the three roster tables the DR citation pairings join, test/test-bgJudgeSlot.js 10/2, test-bridgeComposer.js 13/2, test-judgeWording.js 6/1.
// Every hub pairing's declaration is byte-identical to dac026d7 (test-bridgeCitationPairing's standing roster). No bridge-maker, build, interfaces or
// vocabulary source. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-02 (SPRIGHTLY_OPERA; odite P2, SCD's bridges declared and judged, granted by TQ 2026-12-02, Q33) ═══
// postOditeDrCitationsPescCompose-120226 -> postOditeP2ScdBridgesPescCompose-120226, tag cut ON this commit. Observed RED first at 16b30e92 (25/26;
// odite/P2/suiteP2). CENSUS over this gate's paths (numstat from the postOditeDrCitations tag): ROSTER ROWS ONLY, the five SCD bridges joining the
// tables that list every shipped bridge: lib/bridge-framework/test/test-bgDecl.js 5/2, test-bgJudgeSlot.js 10/1, test-bridgeCitationPairing.js 4/1,
// test-bridgeComposer.js 15/2, test-hubBridging.js 8/3, test-judgeWording.js 4/1. ZERO framework source; no bridge-maker, build, interfaces or
// vocabulary change; the 58 existing bridges' declarations and both hub bridging files byte-identical to e3bb3130 (odite/P2/roster-*.json).
// Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-03 (STAID_HYACINTH; guardFixes merges Build 5b and Build 7, granted by TQ 2026-12-03, Q14; the follow-on of bgNosub's
// re-anchor in the same commit) ═══ postOditeP2ScdBridgesPescCompose-120226 -> postGuardFixes3PescCompose-120326, tag cut ON this commit. Observed RED
// first at b072bb52, the first cut of this commit, amended before use (25/26, fullSuite4 rerun). CENSUS over this gate's paths (numstat from the
// postOditeP2ScdBridges tag): lib/bridge-framework/test/test-bgNosub.js 12/2 ONLY (its PHASE0 and PHASE3 re-anchors). No framework source; no
// bridge-maker, build, interfaces or vocabulary change. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-03 (GENTEEL_GRAMOPHONE; odite P1b, the DCMI Metadata Terms forge and SCD's dcterms citations, granted by TQ 2026-12-03, Q39) ═══
// postGuardFixes3PescCompose-120326 -> postOditeP1bDctermsPescCompose-120326, tag cut ON this commit. Observed RED first by the full suite on odite/p1b
// 369773f5 (325/327; odite/P1b/evidence/fullSuite-369773f5.log). CENSUS over this gate's paths (numstat from the postGuardFixes3 tag): the citation
// roster row scdDctermsCitationDctermsDeclaredCorrespondence in lib/bridge-framework/test/test-bgJudgeSlot.js 4/1, test-bridgeCitationPairing.js 5/2,
// test-bridgeComposer.js 5/2, test-judgeWording.js 5/2; and lib/vocabulary/vocabulary.js 2/1 (STANDARD_FAMILY.DCTERMS), graph-contract.js 5/1 (producer-
// local stem Dcterms; LIST_NAME_RULE_EXEMPTION_BY_NAME rdfTypeList). ZERO framework source; no bridge-maker, build or interfaces change; the facet
// composes from forges/scd/bridges/scdTermIriTargetForm.json alone. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-04 (EAGER_LIBRETTO; cedsHub phase 0, declared identities onto forged nodes, granted by TQ 2026-12-04, Q55; the follow-on of
// bgNosub's Q54 re-anchor, which I failed to follow at once — the standing rule above) ═══ postOditeP1bDctermsPescCompose-120326 ->
// postCedsHubP0PescCompose-120426, tag cut ON this commit. Observed RED first by the gate-6 full suite at cb21cfe2 (25/26). CENSUS over this gate's
// paths (numstat from the postOditeP1b tag), all cedsHub phase 0 (d76c293d, 4489412e, cb21cfe2) and, UNLIKE the moves above, FRAMEWORK SOURCE BY
// DESIGN: bridge-framework.js 66/40, bridgePluginContract.js 27/3, graphSeamRules.js 10/2, bridgeComposer.js 3/0 (matchBasis declaredNodeIdentity:
// the identityTargetIndex pool and the declaredCorrespondenceToBaseNode edge shape), lib/vocabulary/vocabulary.js 1/1; tests test-bgNosub.js 7/1
// (PHASE3 anchor, Q54), test-bridgeComposer.js 6/3, test-bgMaterialisationFanout.js 3/1, test-bgDeclaredIdentity.js 2/2. No bridge-maker, build or
// interfaces change. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-04 (CORDIAL_LACQUER; odite P2b, CTDL-ASN and SCD's borrowed terms judged to the CTDL hub, and Option B, granted by TQ
// 2026-12-04, Q42) ═══ postCedsHubP0PescCompose-120426 -> postOditeP2bPescCompose-120426, tag cut ON this commit. Observed RED first by the gate-2b
// sweep at 7034c7f1 (25/26; odite/P2b/evidence/hermeticSweep-7034c7f1.log). CENSUS over this gate's paths (numstat from the postCedsHubP0 tag):
// FRAMEWORK SOURCE lib/bridge-framework/standardBridgingContract.js 16/1 (Option B, TQ Q41: the optional top-level key recipeOmittedFacetName, a
// string naming a declared facet or refused by name); the roster tests that freeze the plugin lists, test-bgDecl.js 5/2, test-bgJudgeSlot.js 7/0,
// test-bridgeComposer.js 8/0, test-renderedProseIdentifierRule.js 8/1 (the two new judged pairings scdBorrowedCtdlDerivedPlugin and
// ctdlasnJudgedCtdlDerivedPlugin). No bridge-maker, build, interfaces or vocabulary change. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-05 (INGENIOUS_SNUFFBOX; odite P1c, the SCD 2022 edition forge and its edition pairing with the working draft, granted by
// TQ 2026-12-05, Q43, relayed by DECOROUS_INKWELL/GENTEEL_POSY) ═══ postOditeP2bPescCompose-120426 -> postOditeP1cScd2022PescCompose-120526, tag cut ON
// this commit. Observed RED first by the full suite on odite/p1c 59d38d2c (329/331; odite/P1c/evidence/fullSuite-59d38d2c.log). CENSUS over this
// gate's paths (numstat from the postOditeP2b tag): the citation roster row scd2022ScdEditionScdDeclaredCorrespondence in lib/bridge-framework/test/
// test-bgJudgeSlot.js 4/1, test-bridgeCitationPairing.js 5/2, test-bridgeComposer.js 5/2, test-judgeWording.js 5/2; and lib/vocabulary/
// graph-contract.js 1/1 (producer-local stem Scd2022). ZERO framework source; no bridge-maker, build or interfaces change; the pairing composes from
// forges/scd2022/bridges/ alone. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-08 (QUIXOTIC_ARMCHAIR; the follow-on of the odite P6 seam re-anchor, granted by TQ 2026-12-08, Q5) ═══
// postOditeP1cScd2022PescCompose-120526 -> postOditeP6PescCompose-120826, tag cut ON this commit. Observed RED first by the full suite on odite/p7
// 51852044 (332/334; repoCleanup-120826/fullSuite/fullSuite.log). CENSUS over this gate's paths: lib/bridge-framework/test/test-bgNosub.js 7/1, the
// RE-ANCHOR block and PHASE3_ANCHOR_TAG value recording BG-SEAM-UNTOUCHED's move (same shape as the 12-04 Q55 follow-on). ZERO framework source; no
// bridge-maker, build, interfaces or vocabulary change. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-12 (COY_ETCHING; educoreOntologyForge Phase 3, the EDUcoreDmeOntology forge, granted by JOCULAR_EASEL via NIMBLE_MANTEL 2026-12-12) ═══
// postOditeP6PescCompose-120826 -> postOntP3EducoredmeontologyPescCompose-121226, tag cut ON this commit. Observed RED first by the full suite on
// educoreOntologyForge-p3forge 65937180 (npmTest-1.log under dataStores/educoreOntologyForge_121126/p3). CENSUS over this gate's paths (numstat from the
// P6 tag): lib/vocabulary/graph-contract.js 3/1 (producer-local stem Educoredmeontology, 3160ecfb) and lib/vocabulary/vocabulary.js 5/3
// (STANDARD_KIND.ONTOLOGY with its STANDARD_KIND_LIST entry, STANDARD_FAMILY.EDUCOREDMEONTOLOGY, e46835b0). Both ADD MEMBERS ONLY. ZERO framework
// source; no bridge-maker, build or interfaces change. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-12 (VIVACIOUS_TASSEL; educoreOntologyForge Phase 6 joint re-anchor of Phases 4 and 5, granted by JOCULAR_EASEL via NIMBLE_MANTEL 2026-12-12) ═══
// postOntP3EducoredmeontologyPescCompose-121226 -> postOntP5EducoredmeontologyPescCompose-121226, tag cut ON this commit. Observed RED first on the
// campaign head bb0f8391 (25/26; dataStores/educoreOntologyForge_121126/p6/reanchor/before-test-bridgeAcceptancePesc.txt). CENSUS over this gate's
// paths (numstat from the P3 tag): apps/graph-builder/lib/build.js 8/0 ONLY (Phase 4 step 4, 7dd79e29: build.js judges the real member list with the
// ontology-first rule before the manifest is saved). ADD ONLY. No bridge-framework, bridge-maker, interfaces or vocabulary change. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-12 (VIVACIOUS_TASSEL; the sibling of the Phase 5b seamDiffEmpty re-anchor in the same commit, granted under JOCULAR_EASEL's
// standing rule via NIMBLE_MANTEL at the Phase 6 gate) ═══ postOntP5EducoredmeontologyPescCompose-121226 -> postOntP5bEducoredmeontologyPescCompose-121226,
// tag cut ON this commit. Observed RED first at 12ff1fa2, the first cut of this commit, amended before use (25/26;
// dataStores/educoreOntologyForge_121126/p6/reanchor5b/before-test-bridgeAcceptancePesc.txt). CENSUS over this gate's paths (numstat from the P5 tag):
// lib/bridge-framework/test/test-bgNosub.js 7/1 ONLY (its PHASE3_ANCHOR_TAG re-anchor in this commit). No bridge-framework source, no bridge-maker, build,
// interfaces or vocabulary change. Allowed-path list NOT widened.
// ═══ RE-ANCHOR, 2026-12-12 (DOTING_LORGNETTE; educoreOntologyForge Phase 7, the registry compared with the Turtle, granted by JOCULAR_EASEL via NIMBLE_MANTEL 2026-12-12) ═══
// postOntP5bEducoredmeontologyPescCompose-121226 -> postOntP7EducoredmeontologyPescCompose-121226, tag cut ON this commit. Observed RED first on
// educoreOntologyForge-p7compare 49d81a67 (25/26; dataStores/educoreOntologyForge_121126/p7/reanchor/before-test-bridgeAcceptancePesc.txt). CENSUS over this
// gate's paths (numstat from the P5b tag): lib/vocabulary/tools/compareWithOntology.js 535/0, lib/vocabulary/ontologyComparisonAllowances.json 45/0,
// lib/vocabulary/test/test-ontologyComparison.js 241/0, lib/vocabulary/test/fixtures/ontologyComparison/educoreOntology-plantedNotation.ttl 252/0, and
// lib/bridge-framework/test/test-bgNosub.js 6/1 (its POST_D1_BASE_TAG re-anchor in this commit). ADD ONLY; no bridge-framework source, bridge-maker, build,
// interfaces or vocabulary list change. Allowed-path list NOT widened.
const P1_BASELINE_COMMIT = 'postOntP7EducoredmeontologyPescCompose-121226'; // re-anchored by DOTING_LORGNETTE (educoreOntologyForge Phase 7; census in the block above); the tag is cut ON this commit
// the twin range: where the DERIVED order really did move lib/bridge-framework. The same range B4 used.
const MOVED_RANGE = `${expectedCompose.edfiPluginAcceptedCommitRecorded}..${expectedCompose.b4BaselineCommit}`;

const runComposeSection = () => {
	harness.section("SECTION 2 — BG-COMPOSE-PESC: the framework diff from this phase's BASE to the working tree is EMPTY; the SAME command over a range where the framework DID move is NON-EMPTY");

	const real = gitNumstatOver(P1_BASELINE_COMMIT);
	const realUntracked = gitUntrackedUnderFrameworkPaths();
	const realVerdict = composeVerdictOf(real, realUntracked);
	harness.ok(
		`BG-COMPOSE-PESC a the framework diff from ${P1_BASELINE_COMMIT.slice(0, 7)} to the working tree over ${expectedCompose.diffedPathList.length} declared paths is EMPTY, MODIFIED AND UNTRACKED — PESC adds a FOURTH and FIFTH plugin, and a SECOND SUBJECT LABEL, through the SAME seam with ZERO framework change`,
		realVerdict.empty === true,
		`${realVerdict.reason}\n${real.commandText}\n${realUntracked.commandText}`,
	);

	// SCOPE MATCHED TO THE ESTABLISHED GATE RATHER THAN INVENTED. test-bgNosub.js's own token ban walks
	// lib/bridge-framework/** with a recursion that EXCLUDES any directory named 'test' (test-bgNosub.js:88).
	// The framework's SUITES necessarily name plugins — test-bgReg.js has named a plugin since B2 precisely
	// to prove the registry refuses an unregistered name — so this conjunct is over the PRODUCTION tree, on
	// the same footing. Writing a scope from first principles is how a predecessor caught test-bgReg.js by
	// accident; inheriting the established one avoids repeating that.
	const frameworkProductionFileList = (() => {
		const walk = (dirPath) =>
			fs.readdirSync(dirPath, { withFileTypes: true }).reduce((soFar, oneEntry) => {
				if (oneEntry.isFile() && /\.js$/.test(oneEntry.name)) {
					return soFar.concat([path.join(dirPath, oneEntry.name)]);
				}
				return oneEntry.isDirectory() && oneEntry.name !== 'test' && oneEntry.name !== 'node_modules' ? soFar.concat(walk(path.join(dirPath, oneEntry.name))) : soFar;
			}, []);
		return walk(path.join(treeRoot, 'lib', 'bridge-framework'));
	})();
	const namingFileList = frameworkProductionFileList.filter((oneFilePath) => {
		const fileText = fs.readFileSync(oneFilePath, 'utf8');
		return PLUGIN_REGISTRY_ROW_LIST.some((oneRow) => fileText.indexOf(oneRow.bridgeName) !== -1);
	});
	harness.equal(
		`BG-COMPOSE-PESC c no framework PRODUCTION file names EITHER plugin (${frameworkProductionFileList.length} files scanned, test/ excluded as test-bgNosub.js scopes it) — a per-standard reference inside lib/bridge-framework would be a branch by another name`,
		namingFileList.map((onePath) => path.relative(treeRoot, onePath)).join(', '),
		'',
	);

	harness.section('    BG-COMPOSE-PESC twins — the SAME command over real bytes where the framework DID move, plus the three ways a diff gate lies while looking green');
	const moved = gitNumstatOver(MOVED_RANGE);
	const movedVerdict = composeVerdictOf(moved, { status: 0, text: '', stderr: '' });
	harness.ok(
		`RED-OBSERVED BG-COMPOSE-PESC a — the SAME command over ${MOVED_RANGE} (where the DERIVED order really did move the framework) is NON-EMPTY, so the EMPTY above is a MEASUREMENT and not a silence`,
		movedVerdict.empty === false && moved.status === 0,
		`${movedVerdict.reason.slice(0, 300)}\n${moved.commandText}`,
	);
	harness.ok(
		'RED-OBSERVED BG-COMPOSE-PESC a — a numstat line naming ONE modified framework file turns the verdict red',
		composeVerdictOf({ status: 0, text: '1\t0\tlib/bridge-framework/classification.js', stderr: '' }, { status: 0, text: '', stderr: '' }).empty === false,
	);
	harness.ok(
		'RED-OBSERVED BG-COMPOSE-PESC a — an UNTRACKED new file under a framework path turns the verdict red even though git diff reports nothing (the hole this scan exists to close)',
		composeVerdictOf({ status: 0, text: '', stderr: '' }, { status: 0, text: 'lib/bridge-framework/pescSpecialCase.js', stderr: '' }).empty === false,
	);
	harness.ok(
		'RED-OBSERVED BG-COMPOSE-PESC a — a FAILED diff command is RED, never silently EMPTY (an unreadable gate is not a passing gate)',
		composeVerdictOf({ status: 128, text: '', stderr: 'fatal: bad revision' }, { status: 0, text: '', stderr: '' }).empty === false,
	);
};

// ---------------------------------------------------------------------
// SECTION 3 — BG-SEAT-PESC (hermetic: the REAL forge in memory, no Docker)
// ---------------------------------------------------------------------
const SEAT_NAME_LIST = ['effectiveDescription', 'owningTypeName', 'proseSource'];
const COMPOSED_LABEL_LIST = ['PescElementDecl', 'PescAttributeDecl'];
const labelHas = (oneNode, oneLabel) => Array.isArray(oneNode.labels) && oneNode.labels.indexOf(oneLabel) !== -1;

const runSeatSection = (forged, done) => {
	harness.section('SECTION 3 — BG-SEAT-PESC: every declared SUBJECT allow-list name is POPULATED on a node the forge actually emits, and the rendering seat is stamped where it belongs and nowhere else');
	harness.note('this section exists because graphSeamRules.allowListRefusal — the framework\'s OWN guard against an allow-listed name that describes nothing — is DEAD CODE (never called). It closes the hazard FOR THESE PLUGINS. It does NOT fix the framework.');

	const nodeListByLabel = {};
	forged.nodes.forEach((oneNode) => {
		(oneNode.labels || []).forEach((oneLabel) => {
			if (nodeListByLabel[oneLabel] === undefined) {
				nodeListByLabel[oneLabel] = [];
			}
			nodeListByLabel[oneLabel].push(oneNode);
		});
	});

	// SCOPED to the population the plugin actually judges — see the subjectFilter note on the registry.
	const subjectNodeListFor = (oneRow) => (nodeListByLabel[oneRow.subjectLabel] || []).filter(oneRow.subjectFilter);
	const namePopulatedOnSome = (oneName, subjectNodeList) =>
		subjectNodeList.some((oneNode) => {
			const oneValue = oneNode.properties[oneName];
			return oneValue !== undefined && oneValue !== null && oneValue !== '';
		});

	PLUGIN_REGISTRY_ROW_LIST.forEach((oneRow) => {
		const shipped = shippedBridgeEntryFor(oneRow.bridgeName).bridgeDeclaration;
		const subjectNodeList = subjectNodeListFor(oneRow);
		const unpopulatedNameList = shipped.renderingAllowList.subject.filter((oneName) => !namePopulatedOnSome(oneName, subjectNodeList));
		harness.equal(
			`BG-SEAT-PESC a ${oneRow.bridgeName} — every declared SUBJECT allow-list name is non-empty on at least one node of the population it JUDGES (${subjectNodeList.length} of ${(nodeListByLabel[oneRow.subjectLabel] || []).length} '${oneRow.subjectLabel}' nodes; filter: ${oneRow.subjectFilterDescription}). An unpopulated name renders NOTHING, SILENTLY, forever`,
			unpopulatedNameList.join(', '),
			'',
		);
	});

	// THE TWIN — AND IT IS THE ASSERTION THAT FOUND THE DEFECT IN THIS VERY SECTION ON ITS FIRST RUN.
	// `typeAsWritten` is the honest choice rather than an invented string: the property-tier plugin
	// declares it legitimately; it is populated on ZERO of the option-set nodes the sibling judges; and
	// it IS populated elsewhere UNDER THE SAME LABEL, on the DmeClass and DmeSupport nodes. So it
	// discriminates a SCOPED check from an unscoped one — which is precisely the mistake this section
	// made before the subjectFilter existed, and the reason it now does.
	const elementRow = PLUGIN_REGISTRY_ROW_LIST[0];
	const optionSetRow = PLUGIN_REGISTRY_ROW_LIST[1];
	const populatedOnElementSubjects = namePopulatedOnSome('typeAsWritten', subjectNodeListFor(elementRow));
	const populatedOnWholeLabel = namePopulatedOnSome('typeAsWritten', nodeListByLabel[optionSetRow.subjectLabel] || []);
	const populatedOnOptionSetSubjects = namePopulatedOnSome('typeAsWritten', subjectNodeListFor(optionSetRow));
	harness.ok(
		"RED-OBSERVED BG-SEAT-PESC a — 'typeAsWritten' is populated on the ELEMENT plugin's subjects AND on the option-set LABEL at large, but on NONE of the option-set plugin's actual SUBJECTS. An UNSCOPED check calls it populated and is WRONG; the scoped one catches it",
		populatedOnElementSubjects && populatedOnWholeLabel && !populatedOnOptionSetSubjects,
		`element subjects: ${populatedOnElementSubjects}; whole ${optionSetRow.subjectLabel} label: ${populatedOnWholeLabel}; option-set SUBJECTS: ${populatedOnOptionSetSubjects}`,
	);

	const composedSourceNodeList = forged.nodes.filter((oneNode) => COMPOSED_LABEL_LIST.some((oneLabel) => labelHas(oneNode, oneLabel)) && oneNode.properties.pescTier === 'source');
	const missingSeatCount = composedSourceNodeList.filter((oneNode) => SEAT_NAME_LIST.some((oneName) => oneNode.properties[oneName] === undefined)).length;
	harness.ok(
		`BG-SEAT-PESC b the rendering seat is stamped on EVERY composed source-tier declaration (${composedSourceNodeList.length} scanned, a LITERAL population of 17,053 at this freeze) — the MANDATORY RESOLVES_TO seat is not reachable by a declaration at all unless the forge puts it on the node`,
		composedSourceNodeList.length === 17053 && missingSeatCount === 0,
		`${composedSourceNodeList.length} composed source nodes, ${missingSeatCount} missing a seat property`,
	);

	const strayList = forged.nodes.filter(
		(oneNode) =>
			!(COMPOSED_LABEL_LIST.some((oneLabel) => labelHas(oneNode, oneLabel)) && (oneNode.properties.pescTier === 'source' || oneNode.properties.pescTier === 'synthetic')) &&
			SEAT_NAME_LIST.some((oneName) => oneNode.properties[oneName] !== undefined),
	);
	harness.equal('BG-SEAT-PESC b no node OUTSIDE the composed labels carries a seat property — a derived annotation riding onto a tier that cannot regenerate it is the leak syntheticTier.js strips for', String(strayList.length), '0');

	// S-1c. STATED AS THE POSITIVE, not merely the absence of the negative.
	// ⚠️ AND ITS DISCRIMINATING POWER IS REPORTED WITH IT, because I measured that it has none on this
	// corpus: S-1c merges SAME-NAMED definitions, so the merged owner EQUALS the source child's
	// container on all 522 and inheriting is indistinguishable from recomposing FOR THIS FIELD. The
	// registry entry is load-bearing for a DIFFERENT reason, measured separately: without it, three
	// unregistered names enter GAP 3's comparison and move decidedNonSignaturePropertyNames on 7
	// children — a STAMPED property, changing silently. See test/probes/p1_registryOmissionLever.js.
	const mergedChildList = forged.nodes.filter((oneNode) => oneNode.properties.pescTier === 'synthetic' && typeof oneNode.properties.copiedFromStableId === 'string' && COMPOSED_LABEL_LIST.some((oneLabel) => labelHas(oneNode, oneLabel)));
	const nodeByStableId = forged.nodes.reduce((soFar, oneNode) => ({ ...soFar, [oneNode.stableId]: oneNode }), {});
	const ownerMatchCount = mergedChildList.filter((oneChild) => {
		const mergedDefinition = nodeByStableId[oneChild.properties.parentId];
		return mergedDefinition !== undefined && oneChild.properties.owningTypeName === mergedDefinition.properties.name;
	}).length;
	harness.ok(
		`BG-SEAT-PESC c every S-1c merged child's owningTypeName EQUALS its MERGED definition's name (${mergedChildList.length} children, a LITERAL 522 at this freeze). NOTE ITS LIMIT, measured and not assumed: on this corpus the merged owner also equals the source child's container, so this conjunct CANNOT discriminate inheritance from recomposition — it is correct by construction, not proven by data`,
		mergedChildList.length === 522 && ownerMatchCount === 522,
		`${ownerMatchCount} of ${mergedChildList.length} match the merged definition's name`,
	);

	done();
};

// ---------------------------------------------------------------------
// the run — SECTIONS 1 and 2 are hermetic and synchronous; SECTION 3 needs the forge
// ---------------------------------------------------------------------
runPluginSection();
runComposeSection();

const entryBundle = require(path.join(bundleDirPath, 'forgePesc260805'))({ embedder: null });
entryBundle.forge({ sourcePath: path.join(bundleDirPath, 'assets', 'standardSourceData', '01'), owner: moduleName, skipEmbedding: true }, (forgeError, forged) => {
	if (forgeError) {
		harness.note(`the forge REFUSED (${forgeError}) — SECTION 3's conjuncts are UNMEASURED and fail by name below, never silently skipped`);
		harness.report();
		return;
	}
	runSeatSection(forged, () => {
		harness.report();
	});
});
