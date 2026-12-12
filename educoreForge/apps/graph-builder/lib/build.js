'use strict';

// build.js — graphBuilder's -build orchestration. Requires the component modules IN-PROCESS and
// drives the §4.4 build sequence over them, threading real recipe data (tokens, versions, pair
// keys, harvested schema blocks) through the contracts declared in ../interfaces.js.
//
//   build(recipe, { xLog, standardsDatabase, components }, callback)
//       -> callback('', { manifestId, boltUrl, memberCount })
//
// IT DRIVES THE REAL COMPONENTS. Until 2026-07-23 this file drove a set of stub bodies and its
// own header claimed the contract was "already proven here" — which was false: what was proven
// was the STUB contract, and the two had drifted apart in three places at once (a positional
// manifest.add, an id() the manifest never had, and a create() called with three different
// argument shapes expecting a bolt url back). The stubs are gone and the calls below are the
// declared ones.
//
// STANDARDS DATABASE: injected, never discovered here. A manifest writes every schema block
// THROUGH to the store on add, so the store is a stateful shared resource and belongs to the
// orchestrator above this one (polyArch2 §2, "Injected Shared Resources"). It is REQUIRED and has
// no default — standards-database's own rule, carried to its caller: a build that must say where
// it writes cannot fall through to writing the canonical store, which is exactly what happened on
// 2026-07-17.
//
// COMPONENT SEAM: `deps.components` may override any of the four component FACTORIES; anything not
// named falls through to the real module. Production passes nothing and gets the real four. The
// seam exists so a test can drive the whole pipeline WITHOUT Docker, Voyage or a database, and so
// a test can inject a component that FAILS — without it the orchestrator's error paths could never
// be observed firing, and a path never observed is a path unproven.
//
// FIDELITY-GATE SEAM (⟪R-P2-1⟫): `deps.fidelityGateRunner` may override the R-1 in-build
// fidelity gate with a function of the same signature; the documented default is the REAL
// runDeclaredFidelityGate (byte-unchanged production behavior). The hermetic suites inject a
// SELF-ANNOUNCING stub — the real gate reaches a LIVE graph over bolt (docker inspect), which
// no hermetic double provides. A silent skip is not offered.
//
// Pipeline (targetArchitectureDesign §4.4; hub-fold design TQ 2026-07-24):
//   A  forger.forge({..., deriveHub}) -> replayManager.create
//                   -> init(nodeEdges, applyLabels:[StandardBase])
//                   -> harvest(selectionLabels:[StandardBase]) -> manifest.add({..._base}) -> delete
//      THE HUB FOLDS INTO THE BASE. When recipe.hubs names a standard, build.js sets deriveHub on
//      that standard's forge spec; the FORGER then derives the hub and CONCATENATES its nodes/edges
//      into the nodeEdges it returns. So the ordinary [StandardBase] init (which stamps StandardBase
//      on every loaded node, hub nodes included, keeping their intrinsic HubReference/HubDefinition
//      labels) and the ordinary [StandardBase] harvest mint ONE block carrying base + hub, with the
//      hub's HAS_<HUB>_*/IN_HUB edges resolving WITHIN it. There is NO separate hub block, NO separate
//      hub harvest, and NO replay-engine change — build.js never learns hub construction at all.
//   C  per bridge: create -> bridgeMaker.run (labels edges) -> harvest(:BridgedRelation)
//                        -> manifest.add({...}) -> delete
//   compose      -> manifest.refId() over the membership
//   materialize  -> create() (an EMPTY graph, always) then init({ schemaBlocks }) to fill it.
//                   create is MONOMORPHIC: it does not take a manifest and does not return a url.
//                   All polymorphism about putting content INTO a graph lives in init.

const path = require('path');
const fs = require('fs');
const os = require('os');
const { pipeRunner, taskListPlus } = new require('qtools-asynchronous-pipe-plus')();
const { readOptionalBooleanValue } = require('./optional-boolean-value');

// the VOCABULARY REGISTRY — read here for the subject role marker (§1 of the hub-port plan).
// The base block's subject is <standard>@<version> plus the marker its KIND requires; the
// marker comes from ONE table (SCHEMA_BLOCK_KIND_SUFFIX), never a literal composed here.
const vocabulary = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const manifestOrderRule = require(path.join(__dirname, 'manifest-order-rule'));
const bridgeCollisionRuleLib = require(path.join(__dirname, 'bridgeCollisionRule'));
// ⟪R0 proof kit, 2026-10-21, trap T1⟫ a golden recipe refuses a mapping bridge that materialised from no frozen block
const frozenDecisionBlockRuleLib = require(path.join(__dirname, 'frozenDecisionBlockRule'));
const { RECIPE_KIND_RULE } = require(path.join(__dirname, 'recipe'))();
const embeddingCoverageGateLib = require(path.join(__dirname, 'embedding-coverage-gate'));
const forgeCensusGateLib = require(path.join(__dirname, 'forge-census-gate'));
// ⟪educoreOntologyForge P6⟫ the ontology's shapes: one row per shape, ATTEST-ONLY by its gate-name prefix (D13)
const ontologyShapesGateLib = require(path.join(__dirname, 'ontology-shapes-gate'));
// ⟪campaign P2, W-A-3⟫ the frozen decision block header carries the frameworkFingerprint the passport reports
const decisionBlockLib = require(path.join(__dirname, '..', '..', '..', 'lib', 'bridge-framework', 'decisionBlock'));

// the home of per-run build reports: hub prose-divergence and skip reports land under ONE run directory per build
// invocation, so "no report file" always means "the fold did not run", never "the report went somewhere else".
// ⟪deep review 2026-11-21, Build 13, F-37⟫ it is the SETTING [stores] buildLogsDirPath in graphBuilder.ini, refused by
// name when absent; it used to be a constant naming a path on one Mac, which on the educore server would have been a
// fresh, empty tree nobody chose.
const { readRequiredSetting } = require(path.join(__dirname, '..', '..', '..', 'lib', 'required-setting', 'required-setting'));
const BUILD_LOGS_SETTING = Object.freeze({ sectionName: 'stores', settingName: 'buildLogsDirPath', whatItNames: 'the home of every build run directory (build reports, spend, round-trip verdicts)' });

// resolveBuildLogsDirPath — WHERE THIS BUILD'S RUN DIRECTORY GOES (root-and-branch Phase 4, K3b:
// the suite was writing run dirs into the canonical home on every run — the embedded end-to-end
// gate and any build that reaches the CEDS report fold or the round-trip stage — re-littering
// dataStores/buildLogs/ and, once, riding into a commit). Same precedence idiom as
// resolveEmbeddingCacheFilePath: deps.buildLogsDirPath (test/orchestrator injection) wins; absent,
// the command line --buildLogsDirPath is read; absent entirely, the DOCUMENTED default is the
// canonical home above (help.js says so). A supplied-but-empty value is refused BY NAME, never
// silently corrected to the default — an operator who typed it believes it took effect. Returns
// { value } or { error }; no throw, so build() routes a refusal through its callback.
// injectedGetConfig is the hermetic seam (the injectedCommandLineParameters idiom); production passes none and reads
// process.global.getConfig.
const resolveBuildLogsDirPath = (deps, injectedGetConfig) => {
	const commandLineParameters =
		(process.global && process.global.commandLineParameters) || { values: {} };
	const commandLineValue = (commandLineParameters.values.buildLogsDirPath || [])[0];
	const supplied = deps.buildLogsDirPath !== undefined ? deps.buildLogsDirPath : commandLineValue;
	if (supplied === undefined) {
		return readRequiredSetting({ ...BUILD_LOGS_SETTING, getConfig: injectedGetConfig || (process.global && process.global.getConfig), askedBy: 'graphBuilder build' });
	}
	if (typeof supplied !== 'string' || supplied.trim() === '') {
		return {
			error:
				`build: buildLogsDirPath is ${JSON.stringify(supplied)}. When supplied (deps.buildLogsDirPath ` +
				`or --buildLogsDirPath) it must be a non-empty directory path; omit it to use [stores] ` +
				`buildLogsDirPath from graphBuilder.ini. It is not corrected silently.`,
		};
	}
	return { value: supplied };
};

// ⟪R-P2-2, 2026-08-03⟫ the embedding SIDECAR stores' canonical home (same documented-default
// convention): one content-addressed SQLite per standard, named by the block header's
// standardKey verbatim. A VECTORIZED standardBase block persists its raw vectors here and
// carries per-node embeddingRefs in its text — a block is never half a gigabyte of inline
// base64 (the V8 max-string ceiling the 94,602-card hub block exceeded), and block identity
// becomes embedding-excluded BY DESIGN.
// ⟪Round-Trip Perfection Phase 1, 2026-08-04⟫ VECTOR_STORES_DIR_PATH stood here and is GONE. Frozen
// vectors now live in the ONE configured support store, so a per-standard directory constant would be a
// second, code-invented home that nothing consults but that the next reader would reasonably believe
// in. The 19 existing files in that directory are untouched and stay where they are — see the M-3
// supersession note on makeVectorStoreResolver for why they are copied from and never moved.
const vectorStoreModule = require(
	path.join(__dirname, '..', '..', '..', 'lib', 'vector-store', 'vector-store'),
);
// ⟪P2-review M-3, RULED⟫ store filenames derive from the SAME AUTHORITY as the node _source
// stamp — the forge bundle's standardName (resolveBundle; 'ceds' -> 'CEDS' -> CEDS.sqlite3).
// ONE store per standard, SHARED with the incumbent producer BY DESIGN (content-addressed,
// verify-on-read, first-write-wins). Never a casing literal and never the lowercase token:
// on a case-insensitive filesystem the token spelling silently opened the incumbent's file
// while claiming a separate one (the M-3 finding), and on the case-SENSITIVE deploy targets
// it would name a file that does not exist.
const { resolveBundle: resolveForgeBundle } = require(path.join(__dirname, '..', 'apps', 'forger'));

// ⟪RT-13, forge-edfi Phase 4⟫ the round-trip stage: roster composition from parserDescriptor
// declarations + the post-materialization validator run (doctrine §7; R-WO-16..21). The runner
// is a SEAM with the real one as its documented default (the R-P2-1 fidelity-gate idiom):
// hermetic suites inject a SELF-ANNOUNCING stub so no test build writes into the canonical
// buildLogs home — never a silent skip.
const roundTripStageLib = require('./round-trip-stage')();
const layerFramework = require(path.join(__dirname, '..', '..', '..', 'lib', 'layer-framework', 'layer-framework'))();

// =====================================================================
// ⟪JOB 6a⟫ THE PER-BLOCK CONSERVATION ARTIFACT
// =====================================================================
// ONE file per harvested block, in <runDir>/conservation/, beside the round-trip verdicts and read by
// -goldEvalCheck at promotion. Until now the conservation verdict existed ONLY as prose on a status
// line: true, correct, and unreadable by a gate — which is how a certification comes to be trusted
// without ever being re-read, the defect this whole campaign documents.
//
// NAMED BY CONTENT ADDRESS, never by subject. The subject ('ceds@14_0_0_0_base') is human-readable but
// is NOT unique across generations; the block's refId is the address of the exact bytes certified. A
// rebuild that changes a block gets a different refId, so there is simply no artifact at that name and
// a stale PASS cannot be inherited. The subject rides INSIDE the file so a reader can see what was
// certified without a store lookup.
//
// THERE IS NO INDEX FILE, deliberately: the manifest is the index. A second record of which blocks
// exist is precisely the thing that drifts, and -goldEvalCheck enumerates the MANIFEST rather than this
// directory — a population read from the evidence cannot detect its own omission.
const CONSERVATION_SUBDIR_NAME = 'conservation';
const writeConservationArtifact = ({ buildReportsDirPath, schemaBlock }) => {
	const record = schemaBlock === undefined || schemaBlock === null ? undefined : schemaBlock.conservationRecord;
	// REFUSE BY NAME, NEVER NULL-FILL. An artifact that cannot be written must be reported, not skipped:
	// -goldEvalCheck refuses a manifest member with no artifact, so a silent skip here would surface
	// later as an unexplained promotion refusal instead of the real cause.
	if (record === undefined || record === null || typeof record.verdict !== 'string' || typeof record.blockRefId !== 'string') {
		return `the harvest returned no usable conservationRecord (verdict/blockRefId absent), so no conservation artifact was written`;
	}
	const conservationDirPath = path.join(buildReportsDirPath, CONSERVATION_SUBDIR_NAME);
	fs.mkdirSync(conservationDirPath, { recursive: true });
	fs.writeFileSync(path.join(conservationDirPath, `${record.blockRefId}.json`), `${JSON.stringify(record, null, 2)}\n`);
	return null;
};

// ⟪P2-review S-2⟫ resolveHeapAdequacy — refuse a vectorized load the process heap cannot
// hold BEFORE a container is provisioned, naming the remedy. The engine-side JSON.stringify
// in the LOAD path makes a vectorized build's heap appetite a large multiple of the raw
// vector bytes; until the streaming batch write lands, the honest posture is a guard, not a
// devlog sentence (an OOM kill also bypasses dispose-on-failure and strands the scratch
// container — observed 2026-08-03). The multiplier is EMPIRICAL, calibrated on the
// 119,805-node / 1024-dim hubV2 build: raw vector bytes ≈ 0.98GB, observed to OOM at an
// 8GB heap and complete at 24GB — so the estimate uses 16× raw vector bytes + 1GB base,
// which brackets the measurement. heapSizeLimitBytes is injectable so the refusal is
// provable without shrinking a real process's heap.
const HEAP_BYTES_PER_VECTOR_VALUE = 8; // a JS number in a packed double array
const HEAP_LOAD_MULTIPLIER = 16; // empirical: forge copy + shape copy + load stringify + GC headroom
const HEAP_BASE_NEED_BYTES = 1024 * 1024 * 1024; // non-vector material + engine overhead
const resolveHeapAdequacy = ({
	nodeCount,
	embeddingDims,
	heapSizeLimitBytes = require('v8').getHeapStatistics().heap_size_limit,
}) => {
	if (embeddingDims === null || embeddingDims === undefined) {
		return {}; // un-vectorized payload: no vector term; the legacy sizes never OOM'd
	}
	const estimatedNeedBytes =
		nodeCount * embeddingDims * HEAP_BYTES_PER_VECTOR_VALUE * HEAP_LOAD_MULTIPLIER +
		HEAP_BASE_NEED_BYTES;
	if (heapSizeLimitBytes < estimatedNeedBytes) {
		const suggestedMb = Math.ceil((estimatedNeedBytes / (1024 * 1024)) * 1.25);
		return {
			error:
				`build: REFUSED before provisioning — this vectorized load (${nodeCount} nodes × ` +
				`${embeddingDims} dims) is estimated to need ~${Math.ceil(estimatedNeedBytes / (1024 * 1024 * 1024))}GB ` +
				`of heap and this process is limited to ` +
				`${Math.floor(heapSizeLimitBytes / (1024 * 1024 * 1024))}GB. Re-run with ` +
				`node --max-old-space-size=${suggestedMb} (an OOM mid-build would also strand the ` +
				`scratch container — the kill bypasses dispose-on-failure).`,
		};
	}
	return {};
};

// makeVectorStoreResolver — storeResolver(standardKey, cb) -> vectorStore, lazy-open and
// cached per standardKey for the life of ONE build/replay invocation. Used on BOTH sides of
// the block boundary: the Phase-A harvest injects the store for the standard being harvested
// (write side), and materialize/replay/depGraph-restore hand the resolver to the engine so
// each ref-carrying node's vector is stamped back onto its graph node (read side). A store
// file is only ever CREATED when something actually resolves — a build with no vectors
// touches nothing.
// ⟪Round-Trip Perfection Phase 1, 2026-08-04⟫ COLLAPSED TO ONE STORE, per TQ's single-file ruling and
// the supervisor's Q3 authorization. Frozen vectors now live in the ONE configured support store, so
// the resolver opens that file for EVERY standardKey and returns the same handle. supportStoreFilePath
// is REQUIRED — the resolver has no path of its own to fall back to.
//
// M-3 IS SUPERSEDED, NOT FORGOTTEN. The comment above still records the ruling this replaces: one
// store per standard, filename derived from the forge bundle's standardName, deliberately SHARED with
// the incumbent producer. Two parts of it outlive the per-standard filename and are kept alive here on
// purpose:
//
//   * THE DERIVATION LESSON, which is not about vector stores at all. A name must come from an
//     AUTHORITY, never from a casing literal or a lowercase token: on a case-insensitive filesystem
//     the wrong spelling silently opened the incumbent's file while claiming a separate one, and on a
//     case-SENSITIVE deploy target it would name a file that does not exist. The standardKey is still
//     validated through resolveForgeBundle below for exactly that reason — an unresolvable token is a
//     refusal naming it, even though its NAME no longer picks the file. Dropping the check because the
//     filename no longer depends on it would discard the guard and keep only the habit.
//
//   * THE SHARING WITH THE INCUMBENT IS NOW ENDED. The incumbent CLI (forger, edf-replay,
//     edf-migrate-embeddings) lives only in system/codeAttic/cli/lib.d/, and its 19 per-standard stores
//     were COPIED into the support store, then (2026-10-07, campaign P4b, PLAN G17) moved to
//     system/dataStores/zArchive_preFresh_100226/vectorStores/. Nothing in the live tree reads them.
const makeVectorStoreResolver = ({ supportStoreFilePath } = {}) => {
	let openedSupportStore = null;
	return (standardKey, callback) => {
		if (standardKey === undefined || standardKey === null || `${standardKey}`.trim() === '') {
			callback(
				`vectorStoreResolver: a standardKey is REQUIRED to resolve a vector store — ` +
					`nothing is substituted.`,
			);
			return;
		}
		if (typeof supportStoreFilePath !== 'string' || supportStoreFilePath.trim() === '') {
			callback(
				`vectorStoreResolver: a supportStoreFilePath is REQUIRED and has no default. Frozen ` +
					`vectors live in the ONE configured support store ([stores] ` +
					`graphBuilderSupportFilePath); a resolver that does not know which file it is opening ` +
					`is a resolver that can open anywhere.`,
			);
			return;
		}
		// The standardKey is still resolved through the bundle authority even though it no longer
		// picks the filename — see THE DERIVATION LESSON above. An unknown standard is a refusal
		// naming it, because a build harvesting vectors for a standard this tree cannot forge is a
		// caller bug wherever those vectors are being written.
		const resolvedBundle = resolveForgeBundle({ standard: standardKey });
		if (resolvedBundle.error) {
			callback(
				`vectorStoreResolver: '${standardKey}' is not a forgeable standard in this tree — ` +
					`${resolvedBundle.error}`,
			);
			return;
		}
		if (openedSupportStore) {
			callback('', openedSupportStore);
			return;
		}
		const oneStore = vectorStoreModule({});
		oneStore.init({ dbPath: supportStoreFilePath }, (initError) => {
			if (initError) {
				callback(
					`vectorStoreResolver: opening the support store '${supportStoreFilePath}' for frozen ` +
						`vectors: ${initError}`,
				);
				return;
			}
			openedSupportStore = oneStore;
			callback('', oneStore);
		});
	};
};

// NOTE (hub-fold design 2026-07-24): the hub derivation no longer lives here. It moved INTO the
// forger (descriptor discovery + foldHubIntoNodeEdges), which folds each hub standard's hub into
// the nodeEdges it returns. build.js never deserializes a base block, never runs forgeHub, and
// never mints a separate hub block — so the replay-block codec and the hub-forge registry that the
// first Phase-3 attempt required here are gone.

// The four component modules. bridgeMaker is REAL-required but STUB-BODIED by design as of
// 2026-07-22 (its body lands with Phase C bridging); the other three have real bodies. There is no
// stub-components.js any more — a second set of implementations is a second contract, and the
// drift this file just had is what that costs.
// The replay-manager MODULE (not the factory it default-exports). Held by name because its
// static exports carry the declared conservation exemption, and a caller must NAME that value
// rather than repeat a string literal that could drift from the one harvest compares against.
const replayManagerModule = require(path.join(__dirname, '..', 'apps', 'replay-manager'));

const defaultComponents = {
	forger: require(path.join(__dirname, '..', 'apps', 'forger')),
	replayManager: replayManagerModule,
	bridgeMaker: require(path.join(__dirname, '..', 'apps', 'bridge-maker')),
	manifestEditor: require(path.join(__dirname, '..', 'apps', 'manifest-editor')),
};

// ⟪JOB 4, 2026-09-07⟫ THE JUDGE PROVIDER REGISTRY — and this file no longer `require`s a single judge.
// It used to require TWO factories directly (the real Anthropic reranker and the debug stand-in) and choose
// between them with a flag, which meant the orchestrator knew the name of every judge that existed and a
// third provider could not be added without editing this file. Now ONE config key selects a provider,
// adding a provider is a new file plus one data row in the registry, and build.js contains ZERO direct
// requires of any judge factory — asserted as gate G4-a with the denominator stated.
//
// The debug vocabulary the --useDebugJudge override needs (the registered rule names, the register's
// DEFAULT_RULE, and DEBUG_MARK for the loud status line) is re-exported by the registry, DERIVED from
// debugJudge rather than restated, so adding a rule to that register still needs no edit here.
const judgeProviderRegistryLib = require(path.join(__dirname, '..', 'apps', 'bridge-maker', 'lib', 'judgeProviderRegistry'));
// ⟪spend ledger R1, 2026-10-21⟫ THE SPEND LEDGER: the pricing table, the latency meter (the clock lives here, outside BG-DET's trees),
// and the per-build / lifetime ledger writer
const spendPricingLib = require(path.join(__dirname, '..', '..', '..', 'lib', 'spend-ledger', 'spendPricing'));
const spendLedgerLib = require(path.join(__dirname, '..', '..', '..', 'lib', 'spend-ledger', 'spendLedger'));
const latencyMeterLib = require(path.join(__dirname, '..', '..', '..', 'lib', 'spend-ledger', 'latencyMeter'));

// SPEND_LEDGER_CONFIG_SECTION_NAME — graphBuilder.ini [spendLedger]: spendPricingFilePath (the pricing ini) and
// lifetimeLedgerFilePath (the append-only JSONL every build adds its line to). Precedence, the buildLogsDirPath idiom:
// deps.<name> (the test seam) > --<name> on the command line (a CLI suite points a build at scratch files) > the ini.
const SPEND_LEDGER_CONFIG_SECTION_NAME = 'spendLedger';
const spendLedgerSettingFor = ({ deps, configSection, settingName }) => {
	if (deps[settingName] !== undefined) {
		return deps[settingName];
	}
	const commandLineValueList = process.global && process.global.commandLineParameters && process.global.commandLineParameters.values ? process.global.commandLineParameters.values[settingName] : undefined;
	return Array.isArray(commandLineValueList) && commandLineValueList.length ? commandLineValueList[0] : configSection[settingName];
};
// resolveSpendLedgerConfig — { spendPricer, lifetimeLedgerFilePath } | { error }. Both paths are required and have no
// default: a build that cannot price what it spends is refused before it spends anything.
const resolveSpendLedgerConfig = (deps) => {
	const configSection = process.global && process.global.getConfig ? process.global.getConfig(SPEND_LEDGER_CONFIG_SECTION_NAME) || {} : {};
	const spendPricingFilePath = spendLedgerSettingFor({ deps, configSection, settingName: 'spendPricingFilePath' });
	const lifetimeLedgerFilePath = spendLedgerSettingFor({ deps, configSection, settingName: 'lifetimeLedgerFilePath' });
	if (typeof lifetimeLedgerFilePath !== 'string' || lifetimeLedgerFilePath.trim() === '') {
		return { error: `graphBuilder build: [${SPEND_LEDGER_CONFIG_SECTION_NAME}].lifetimeLedgerFilePath is ${JSON.stringify(lifetimeLedgerFilePath)} in graphBuilder.ini (no deps.lifetimeLedgerFilePath or --lifetimeLedgerFilePath given). Every build appends what it spent there; there is no default.` };
	}
	const loadedPricing = spendPricingLib.loadSpendPricing({ pricingFilePath: spendPricingFilePath });
	if (loadedPricing.error) {
		return { error: `graphBuilder build: the spend pricing table ([${SPEND_LEDGER_CONFIG_SECTION_NAME}].spendPricingFilePath) is unusable: ${loadedPricing.error}` };
	}
	return { spendPricer: loadedPricing.spendPricer, lifetimeLedgerFilePath };
};

// spendMeteredInferenceConfigFor — the resolved inferenceConfig with its judge METERED (latencyMeter, wall clock) and the
// pricer beside it. The meter is a frozen copy of the provider with rerank wrapped; every identity member is the
// provider's own, so no cache key moves. No judge (a plain build) leaves the config as it was, plus the pricer.
const spendMeteredInferenceConfigFor = ({ inferenceConfig, spendPricer }) => {
	if (!inferenceConfig || !inferenceConfig.llmClient) {
		return { inferenceConfig: { ...(inferenceConfig || {}), spendPricer } };
	}
	const metered = latencyMeterLib.latencyMeteredJudgeClientFor({ judgeClient: inferenceConfig.llmClient, readClockMs: () => Date.now() });
	if (metered.error) {
		return { error: `graphBuilder build: ${metered.error}` };
	}
	return { inferenceConfig: { ...inferenceConfig, llmClient: metered.judgeClient, spendPricer } };
};

// parsePositiveInteger — the SAME reader lib/sourceWindow.js applies at slice time, required here so
// a malformed --limit/--offset is refused identically whether it is caught eagerly (before forging)
// or at the moment the window is applied. Two readers would be two chances to disagree.
const { parsePositiveInteger, namedSetShapeErrorFor, bothSelectorsRefusalText } = require(path.join(__dirname, '..', 'apps', 'bridge-maker', 'lib', 'sourceWindow'));

// ⟪deep review 2026-11-21, Build 13, F-37⟫ EVERY judge provider's credentials ini is the SETTING
// [judgeProviderConfigFilePath] <providerName> in graphBuilder.ini, keyed by the registry's provider names (data, not a
// branch per provider). It used to be ONE constant for anthropic, a path on one Mac; jev, jevOpus and ollama were handed
// nothing and fell to their clients' own defaults (paths on the same Mac). Now every provider with a configured line is
// handed its path, and the SELECTED provider without one is refused by name, so on this path no client default is ever
// consulted. The clients' constants stay (apps/bridge-maker/lib is inside decisionBlock.js FINGERPRINT_ROOT_LIST, so
// editing them moves the frameworkFingerprint): open for the next fingerprint-moving build.
const JUDGE_PROVIDER_CONFIG_SECTION_NAME = 'judgeProviderConfigFilePath';
const resolveJudgeProviderConfigFilePathByProviderName = ({ selectedProviderName, deps = {}, getConfig }) => {
	const injectedByProviderName = deps.judgeProviderConfigFilePathByProviderName || {};
	const configuredByProviderName = typeof getConfig === 'function' ? getConfig(JUDGE_PROVIDER_CONFIG_SECTION_NAME) || {} : {};
	const configFilePathByProviderName = { ...configuredByProviderName, ...injectedByProviderName };
	// an unselected or unknown provider name is the registry's to refuse (constructJudgeProvider names the selectable ones)
	if (typeof selectedProviderName !== 'string' || !judgeProviderRegistryLib.KNOWN_PROVIDER_NAME_LIST.includes(selectedProviderName) || selectedProviderName === judgeProviderRegistryLib.DEBUG_JUDGE_PROVIDER_NAME || injectedByProviderName[selectedProviderName] !== undefined) {
		return { value: configFilePathByProviderName };
	}
	const selectedResolution = readRequiredSetting({ getConfig, sectionName: JUDGE_PROVIDER_CONFIG_SECTION_NAME, settingName: `${selectedProviderName}`, whatItNames: `the credentials ini of the '${selectedProviderName}' judge, the judge [judgeProvider] judgeProviderName selects`, askedBy: 'graphBuilder build' });
	return selectedResolution.error ? { error: selectedResolution.error } : { value: configFilePathByProviderName };
};

// Label vocabulary — BARE NAMES. The colons in ':BridgedRelation:' are Cypher notation, not part
// of the name; a constant carrying them would create a label literally called ':BridgedRelation:'.
// These are handed DOWN: init stamps them, harvest selects on them, so the producing side and the
// harvesting side agree by parameter instead of by two hopeful literals.
const BASE_GRAPH_LABEL = 'StandardBase';
// ⟪campaign P2, W-B-13⟫ the bridge pair-label prefix has one home, graph-contract (BRIDGE_PAIR_LABEL_PREFIX)
const RELATION_LABEL = vocabulary.BRIDGE_PAIR_LABEL_PREFIX;

// minimal sequential async iterator (err-string convention). taskListPlus sequences a KNOWN list
// of steps; this sequences an unknown-length list of items, each of which is itself a taskList.
const eachSeries = (items, iterator, done) => {
	let index = 0;
	const step = () => {
		if (index >= items.length) {
			done('');
			return;
		}
		const item = items[index];
		index += 1;
		iterator(item, (err) => {
			if (err) {
				done(err);
				return;
			}
			step();
		});
	};
	step();
};

// materializeSchemaBlocks — RESTORE a resolved set of schema blocks into a FRESH eval graph, and
// hand back { manifestId, boltUrl, memberCount }. This is the pure materialize/restore tail shared by
// TWO callers: composeAndMaterialize (a manifest just composed by a -build) and replay (a manifest
// OPENED from storage by -replay). Both do the identical last act — create an EMPTY graph, then
// init({schemaBlocks}) to fill it — so it lives once here rather than drifting apart in two places.
// It takes ALREADY-RESOLVED blocks: resolving a manifest's members is the caller's step (compose
// names its failure 'compose failed'; replay names its own), and keeping that out of here is what lets
// the messages below stay identical for both. create is MONOMORPHIC (no manifest, no url back) and the
// RESTORATION init carries no applyLabels — a harvested block already carries its stamped labels.
// DISPOSE-ON-FAILURE (Item 4): the eval graph is created here and is the product ONLY on success; an
// init failure disposes it rather than stranding a live DEV_* container. No forger, no bridge.
// =====================================================================================
// R-1, the fidelity gate: the round trip FAILS THE BUILD, it does not merely report
// =====================================================================================
// ⟪TQ, 2026-08-02: "yes, R1 please"⟫
//
// Until this existed, CEDS round-trip fidelity was a verb somebody had to remember to run.
// A future change could break it, the build would succeed, and nothing would say a word.
// Everything proven about the graph rested on someone CHOOSING to look. That is the whole
// distance between "we proved it" and "it stays proven".
//
// RUNS ONLY WHEN A STANDARD OF THE BUILD DECLARES IT (R5 S4: the gate lives in the declaring bundle). A recipe with no
// declarer has nothing to check, and a gate that fires on irrelevant builds gets disabled by the first person it inconveniences.
//
// THE ESCAPE HATCH REQUIRES YOU TO NAME THE NUMBER. `--allowFidelityLoss=<n>` accepts up to
// n lost statements and NOTHING ELSE -- any loss above n still fails, and INVENTION always
// fails regardless. So the flag cannot be left on to absorb a future regression: it is a
// statement about a specific known gap, not a mute button. A plain on/off skip is exactly
// the expectFail masking gate M-2 forbids, and it is deliberately not offered.
//
// ⟪lane R, 2026-10-05; FINDING 5-A⟫ ON SUCCESS IT REPORTS WHICH SUCCESS: callback('', fidelityAttestation), the
// BuildAttestation row { gate: 'fidelity', verdict, detail, inventedTotal } — notRun when no standard declares a gate (skipped),
// pass on a genuine pass, passWithAllowedLoss when the loss it found was allowed under --allowFidelityLoss. Until then it
// called back with nothing, the three were indistinguishable, and the row read notRun on every build.
// runReplayFidelityGate — the fidelity runner a -replay hands materialize (campaign P2, R1 finding). A replay forges nothing:
// its blocks were gated when they were forged, and R-1 here has no fresh forge to round-trip. Until this existed the replay
// handed the REAL gate an empty token list and the row read "CEDS is not among this build's standards ([])" on a graph
// that holds CEDS. The row now says what happened.
const REPLAY_FIDELITY_DETAIL = 'replay: no forge ran in this materialize, so R-1 has no freshly forged standard to round-trip; the stored blocks were gated when they were forged';
const runReplayFidelityGate = (runnerArguments, callback) => callback('', { gate: 'fidelity', verdict: vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN, detail: REPLAY_FIDELITY_DETAIL });

// runDeclaredFidelityGate — ⟪R5 S4, 2026-10-21⟫ the R-1 runner build() hands materialize: it runs the fidelity gate a
// standard of this recipe DECLARES (parserDescriptor.ini fidelityGateModule=, a module exporting runFidelityGate) and names
// no standard itself. No declarer → the notRun row, naming the skip. Two declarers → REFUSED (one fidelity row per build;
// the day a second hub carries a gate, the row needs a design, not a guess). A recipe token whose bundle does not resolve
// is REFUSED by name rather than read as "declares nothing". The gate body (the CEDS round trip and its refusals) lives in
// the declaring bundle: forges/ceds/lib/cedsFidelityGate.js.
const runDeclaredFidelityGate = ({ xLog, graphName, standardTokens, commandLineParameters }, callback) => {
	const tokenList = (standardTokens || []).map((one) => String(one).toLowerCase());
	const bundleList = tokenList.map((oneToken) => ({ standardToken: oneToken, bundle: resolveForgeBundle({ standard: oneToken }) }));
	const unresolvedList = bundleList.filter((oneEntry) => oneEntry.bundle.error);
	if (unresolvedList.length) {
		callback(`graphBuilder build: the fidelity gate cannot tell which standard declares it -- ${unresolvedList.map((oneEntry) => `'${oneEntry.standardToken}': ${oneEntry.bundle.error}`).join('; ')}`);
		return;
	}
	const declarerList = bundleList.filter((oneEntry) => oneEntry.bundle.fidelityGateModulePath !== undefined);
	if (declarerList.length === 0) {
		callback('', {
			gate: 'fidelity',
			verdict: vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN,
			detail: `skipped: no standard in this build declares a fidelity gate (${JSON.stringify(tokenList)}), so R-1 has nothing to round-trip`,
			inventedTotal: null,
			// ⟪guardFixes Build 1a⟫ the skip as a field, so -goldEvalCheck accepts this notRun without reading the prose
			fidelityGateDeclared: false,
		});
		return;
	}
	if (declarerList.length > 1) {
		callback(`graphBuilder build: ${declarerList.map((oneEntry) => oneEntry.standardToken).join(' and ')} each declare a fidelity gate; a build records one fidelity row, so which one decides is a design question, REFUSED rather than guessed`);
		return;
	}
	const declarer = declarerList[0];
	if (!fs.existsSync(declarer.bundle.fidelityGateModulePath)) {
		callback(`graphBuilder build: '${declarer.standardToken}' declares fidelityGateModule ${declarer.bundle.fidelityGateModulePath}, which is not on disk`);
		return;
	}
	const gateModule = require(declarer.bundle.fidelityGateModulePath);
	if (typeof gateModule.runFidelityGate !== 'function') {
		callback(`graphBuilder build: ${declarer.bundle.fidelityGateModulePath} declares no runFidelityGate({ xLog, graphName, commandLineParameters, bundleDirPath }, callback)`);
		return;
	}
	gateModule.runFidelityGate({ xLog, graphName, commandLineParameters, bundleDirPath: declarer.bundle.bundleDir }, callback);
};

// fidelityAttestationFaultFor(fidelityAttestation) → '' | the named fault. What a fidelity runner's success report must be:
// the BuildAttestation row for gate 'fidelity', with a verdict from vocabulary.BUILD_ATTESTATION_VERDICT_LIST.
const fidelityAttestationFaultFor = (fidelityAttestation) => {
	if (!fidelityAttestation || typeof fidelityAttestation !== 'object') {
		return (
			`the fidelity gate runner succeeded without reporting which success (got ${JSON.stringify(fidelityAttestation)}); ` +
			`it must call back ('', { gate: 'fidelity', verdict, detail }) so the BuildAttestation row says whether R-1 ran, ` +
			`passed, or passed only under an allowed loss — never a guess`
		);
	}
	if (fidelityAttestation.gate !== 'fidelity') {
		return `the fidelity gate runner reported gate ${JSON.stringify(fidelityAttestation.gate)}, not 'fidelity'`;
	}
	if (vocabulary.BUILD_ATTESTATION_VERDICT_LIST.indexOf(fidelityAttestation.verdict) === -1) {
		return (
			`the fidelity gate runner reported verdict ${JSON.stringify(fidelityAttestation.verdict)}, which is not one of ` +
			`${vocabulary.BUILD_ATTESTATION_VERDICT_LIST.join(', ')}`
		);
	}
	return '';
};

// frameworkFingerprintListFor — ⟪campaign P2, W-A-3⟫ the frameworkFingerprint of every decision block this build
// materialised, read from the frozen header in the decision store by the pairKey each run report named. A run that froze no
// block contributes nothing. A pairKey the store cannot answer is refused by name: the run report said a block exists.
const frameworkFingerprintListFor = ({ decisionStore, pairKeyList }, callback) => {
	if (pairKeyList.length === 0) {
		callback('', []);
		return;
	}
	if (!decisionStore || typeof decisionStore.getDecisionBlock !== 'function') {
		callback(`materialize failed: ${pairKeyList.length} decision block(s) were materialised but no decisionStore can be read for their frameworkFingerprint`);
		return;
	}
	const fingerprintList = [];
	eachSeries(
		pairKeyList,
		(onePairKey, oneDone) => {
			decisionStore.getDecisionBlock({ pairKey: onePairKey }, (getError, stored) => {
				if (getError || !stored || typeof stored.frozenText !== 'string') {
					oneDone(`materialize failed: the decision block for ${onePairKey} could not be read for its frameworkFingerprint${getError ? `: ${getError}` : ''}`);
					return;
				}
				const parsed = decisionBlockLib.parseFrozenText(stored.frozenText);
				if (parsed.error) {
					oneDone(`materialize failed: the decision block for ${onePairKey}: ${parsed.error.message || parsed.error}`);
					return;
				}
				fingerprintList.push(parsed.block.header.frameworkFingerprint);
				oneDone();
			});
		},
		(err) => (err ? callback(err) : callback('', fingerprintList)),
	);
};

// roundTripRowFor — the roundTrip BuildAttestation row, READ FROM THE STAGE'S OWN REPORT, never composed (the runner
// distinguishes its outcomes: an error is returned as an error; a non-run reports stageRan false WITH a disposition).
// ⟪campaign P2, W-A-4 / V1-C18⟫ a run carries its TOTALS (graph-contract §4: roundTripClean, inventedTotal, lostTotal,
// explicitlyOmittedTotal, standardCount) summed over the standards that ran, and the verdict is DERIVED from them: pass
// only when every ran standard is clean and nothing was lost or invented — so 'fail' is reachable, and names the
// standards that failed. Before P2 a stage that ran read 'pass' whatever its rows said.
// ⟪G21⟫ and its OMISSION DECLARATION (graph-contract §4 explicitOmissionDeclarationList): one line per ran standard, the
// stage row's explicitOmissionDeclarationText — what it omitted, by kind, under which rule, with the rule's caveat — so the
// in-graph certificate declares the omissions instead of counting them bare. A ran standard without one is UNMEASURED.
const ROUND_TRIP_TOTAL_FIELD_LIST = Object.freeze(['lostTotal', 'inventedTotal', 'explicitlyOmittedTotal']);
const hasDeclarationText = (oneRow) => typeof oneRow.explicitOmissionDeclarationText === 'string' && oneRow.explicitOmissionDeclarationText.trim() !== '';
// ⟪lane REFORGE, forgeClean R3, 2026-10-08⟫ the summary is named RELATIVE to the build's run directory. This row carries
// :ForgedNode and so sits inside the determinism fingerprint (build-attestation-finisher S2); the absolute path carried the run
// directory's name, which carries the build's start time, and was the one channel-A difference between two from-scratch builds.
const ROUND_TRIP_SUMMARY_RELATIVE_PATH = `${require('./round-trip-stage').STAGE_SUBDIR_NAME}/${require('./round-trip-stage').STAGE_SUMMARY_FILE_NAME}`;
const roundTripRowFor = (roundTripStageReport) => {
	if (roundTripStageReport && roundTripStageReport.stageRan === false) {
		return { gate: 'roundTrip', verdict: vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN, detail: `${roundTripStageReport.disposition || 'the runner reported no disposition'}` };
	}
	if (!roundTripStageReport || !roundTripStageReport.summaryFilePath || !Array.isArray(roundTripStageReport.standards)) {
		return {
			gate: 'roundTrip',
			verdict: vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN,
			detail:
				'the stage neither reported stageRan false nor wrote a summary with its standards — its outcome is not ' +
				'establishable from what it returned, and notRun is the honest reading of an unestablishable outcome',
		};
	}
	const ranRowList = roundTripStageReport.standards.filter((oneRow) => oneRow.ran === true);
	// a standard that RAN must report its totals: one that did not is UNMEASURED and fails the row by name (campaign P2
	// self-audit — the totals were read with '|| 0', so an unmeasured standard summed as clean)
	const unmeasuredTokenList = ranRowList.filter((oneRow) => ROUND_TRIP_TOTAL_FIELD_LIST.some((fieldName) => !Number.isInteger(oneRow[fieldName])) || !hasDeclarationText(oneRow)).map((oneRow) => oneRow.token);
	const explicitOmissionDeclarationList = ranRowList.filter(hasDeclarationText).map((oneRow) => oneRow.explicitOmissionDeclarationText);
	const totalOf = (fieldName) => ranRowList.filter((oneRow) => Number.isInteger(oneRow[fieldName])).reduce((runningTotal, oneRow) => runningTotal + oneRow[fieldName], 0);
	const failedTokenList = ranRowList.filter((oneRow) => oneRow.roundTripClean !== true || unmeasuredTokenList.indexOf(oneRow.token) !== -1 || oneRow.lostTotal > 0 || oneRow.inventedTotal > 0).map((oneRow) => oneRow.token);
	const lostTotal = totalOf('lostTotal');
	const inventedTotal = totalOf('inventedTotal');
	const explicitlyOmittedTotal = totalOf('explicitlyOmittedTotal');
	const cleanCount = ranRowList.filter((oneRow) => oneRow.roundTripClean === true).length;
	// ⟪lane DES, cedsRichness-101226⟫ a standard's LAYER (row carrying layerKey, token '<standard>:<layerKey>') runs, counts in
	// the totals and declares its own omission line, but is not a standard: standardCount counts standards only, and the
	// detail names the layers apart (a build with no layer writes the text it always wrote)
	const ranStandardCount = ranRowList.filter((oneRow) => oneRow.layerKey === undefined).length;
	const ranLayerCount = ranRowList.length - ranStandardCount;
	return {
		gate: 'roundTrip',
		verdict: ranRowList.length > 0 && failedTokenList.length === 0 ? vocabulary.BUILD_ATTESTATION_VERDICT.PASS : vocabulary.BUILD_ATTESTATION_VERDICT.FAIL,
		detail:
			`${ranStandardCount} standard(s)${ranLayerCount > 0 ? ` and ${ranLayerCount} standard layer(s)` : ''} ran: clean ${cleanCount}/${ranRowList.length}, lost ${lostTotal}, invented ${inventedTotal}, ` +
			`explicitly omitted ${explicitlyOmittedTotal}, declared per standard: ${explicitOmissionDeclarationList.join(' | ') || 'none'}` +
			`${unmeasuredTokenList.length ? `; UNMEASURED (ran, reported no totals or no omission declaration): ${unmeasuredTokenList.join(', ')}` : ''}` +
			`${failedTokenList.length ? `; FAILED: ${failedTokenList.join(', ')}` : ''}${ranRowList.length === 0 ? '; no standard ran, so nothing was certified' : ''}; summary ${ROUND_TRIP_SUMMARY_RELATIVE_PATH} in the build's run directory`,
		roundTripClean: ranRowList.length > 0 && failedTokenList.length === 0,
		inventedTotal,
		lostTotal,
		explicitlyOmittedTotal,
		explicitOmissionDeclarationList,
		standardCount: ranStandardCount,
	};
};

// ⟪campaign P2, W-A-8 / V1-C22⟫ the finish report's parts that reach the build log: DATA, one status line per path, so the
// passport summary, the degraded edge families, the exemplar counts and the XOR recheck stop dying inside the callback.
const FINISH_REPORT_LOG_FIELD_LIST = Object.freeze([
	'passport.summary',
	'passport.edgeReportList',
	'passport.degradedList',
	'passport.trust',
	'exemplarVerification.summary',
	'exemplarVerification.rowCounts',
	'exemplarVerification.zeroRowFindings',
	'verificationAttestation.summary',
	'xorRecheck',
]);
const valueAtPath = (sourceObject, dottedPath) => dottedPath.split('.').reduce((soFar, oneSegment) => (soFar === undefined || soFar === null ? undefined : soFar[oneSegment]), sourceObject);
// finishReportLogLinesFor — the finish report -> { lineList, pickedByPath }: one '[finish] <path>: <value>' line per declared
// path (a string value as-is, anything else as JSON), plus one line per degraded edge family naming its absenceMeaning
const finishReportLogLinesFor = (finishReport) => {
	const pickedByPath = FINISH_REPORT_LOG_FIELD_LIST.reduce((soFar, onePath) => ({ ...soFar, [onePath]: valueAtPath(finishReport, onePath) }), {});
	const lineList = FINISH_REPORT_LOG_FIELD_LIST.map((onePath) => `[finish] ${onePath}: ${typeof pickedByPath[onePath] === 'string' ? pickedByPath[onePath] : JSON.stringify(pickedByPath[onePath])}`).concat(
		(valueAtPath(finishReport, 'passport.degradedList') || []).map((oneEntry) => `[finish] DEGRADED ${oneEntry.edgeType}: ${oneEntry.absenceMeaning}`),
	);
	return { lineList, pickedByPath };
};


// ⟪guardFixes Build 1a, F-1 / F-22⟫ A FAILED GATE STOPS THE BUILD (vocabulary.BUILD_ATTESTATION_VERDICT: 'a failed build gate
// stops the build'). Until then a gate row could say fail and materialize called back success: the row was recorded, never
// enforced. Every gate still runs and finish still writes every row (the graph's certificate says what failed), the run
// directory gets the rows file, and THEN the refusal names each failed gate. The manifest was saved at compose: it is
// addressed by its membership, so a verdict on it would be shared with every build of the same blocks; the refusal names
// it as not certified by this build instead. The eval golden is not retained, like every other materialize failure.
// gateAttestationRows.json — the rows the build handed finish, read by -goldEvalCheck (container-free) and, from Build 1b,
// compared by -stampPromotion with the BuildAttestation rows in the graph.
const GATE_ATTESTATION_ROWS_FILE_NAME = require('./gold-eval-gate-rows').GATE_ATTESTATION_ROWS_FILE_NAME;
const failedGateRefusalFor = ({ gateResultList: everyGateRowList, manifestId, graphName }) => {
	// ⟪educoreOntologyForge P6, D13⟫ a failed ontology shape writes a fail row and never stops a build: rows named by
	// ontology-shapes-gate's ATTEST_ONLY_GATE_NAME_PREFIX are set aside here, and every other failed gate still refuses
	const gateResultList = everyGateRowList.filter((oneRow) => !oneRow || !ontologyShapesGateLib.isAttestOnlyGateName(oneRow.gate));
	const failedRowList = gateResultList.filter((oneRow) => !!oneRow && oneRow.verdict === vocabulary.BUILD_ATTESTATION_VERDICT.FAIL);
	if (failedRowList.length === 0) {
		return '';
	}
	return (
		`materialize REFUSED: ${failedRowList.length} build gate(s) recorded fail, and a failed gate stops the build — ` +
		`${failedRowList.map((oneRow) => `${oneRow.gate}: ${oneRow.detail}`).join(' | ')}. ` +
		`Manifest ${manifestId} stays in the store (it is addressed by its membership, not by a verdict) and is NOT certified by this run; the eval golden '${graphName}' is not retained`
	);
};
const gateAttestationRowsDocumentFor = ({ gateResultList, manifestId, buildRecipeHash }) => ({ manifestRefId: manifestId, recipeHash: buildRecipeHash, gateRowList: gateResultList });

const materializeSchemaBlocks = ({ xLog, replay, resolvedSchemaBlocks, manifestId, memberCount, standardTokens, commandLineParameters, fidelityGateRunner, storeResolver, storeReader, roundTripStageRunner, roundTripStageSpec, frameworkFingerprintList, embeddingCoverageGateRunner, finishReportFilePath, forgeCensusGateRunner, forgeCensusSpec, buildRecipeHash, ontologyShapesGateRunner, ontologyShapesSpec }, callback) => {
	// ⟪campaign P2, W-C-21⟫ the forgeCensus gate (injected, real default in both callers) and its spec: the build's forge
	// counts, or an EXPLICIT null for a -replay, which forged nothing
	if (typeof forgeCensusGateRunner !== 'function' || forgeCensusSpec === undefined) {
		callback(`materialize failed: a forgeCensusGateRunner and a forgeCensusSpec (null for a replay) are REQUIRED — an unstated gate would be indistinguishable from a passed one`);
		return;
	}
	// ⟪campaign P2, W-A-8⟫ where the whole finish report is written: a path for a -build (its run directory), or an EXPLICIT
	// null for a -replay, which has no run directory (the log lines are printed either way)
	if (finishReportFilePath !== null && (typeof finishReportFilePath !== 'string' || !finishReportFilePath)) {
		callback(`materialize failed: finishReportFilePath is REQUIRED — a path for the run's finishReport.json, or null when the caller has no run directory (a -replay)`);
		return;
	}
	// ⟪guardFixes Build 1a, F-3⟫ a run with a directory writes the gate rows there, and they carry the hash of the recipe THIS
	// build read (manifestEditor's recipeHash, before any store dedup): the manifest row keeps the hash of whichever recipe first
	// composed its membership, so -goldEvalCheck compares the recipe it reads with this one, not with the store's
	if (finishReportFilePath !== null && typeof buildRecipeHash !== 'string') {
		callback(`materialize failed: buildRecipeHash is REQUIRED as a string when the run has a directory (the gate rows record which recipe this build read; '' when the caller had no recipe text)`);
		return;
	}
	// ⟪campaign P2, W-A-11⟫ the embeddingCoverage gate arrives INJECTED like the fidelity gate (both in-module callers resolve
	// it from deps with the real gate, embedding-coverage-gate.js, as the documented default); absence is refused here.
	if (typeof embeddingCoverageGateRunner !== 'function') {
		callback(`materialize failed: an embeddingCoverageGateRunner is REQUIRED (the caller resolves deps.embeddingCoverageGateRunner with the real gate as its documented default) — an unstated gate would be indistinguishable from a passed one`);
		return;
	}
	// ⟪campaign P2, W-A-3⟫ the decision blocks' framework fingerprints for the passport: a LIST, empty when no decision block
	// was materialised (every -replay). Absence is refused — it would read as a fingerprint never asked for.
	if (!Array.isArray(frameworkFingerprintList)) {
		callback(`materialize failed: frameworkFingerprintList is REQUIRED as a list (empty when no decision block was materialised)`);
		return;
	}
	// ⟪R-P2-2⟫ the vector-store RESOLVER is REQUIRED here (both in-module callers supply it;
	// the engine consults it only for ref-carrying nodes, so legacy inline blocks restore
	// exactly as before). An absent resolver would restore a ref-style block into a graph
	// whose nodes carry embeddingRef but NO embedding — a silently vector-less graph that
	// every downstream cosine would search blind. Refused by name instead.
	if (typeof storeResolver !== 'function') {
		callback(
			`materialize failed: a storeResolver is REQUIRED (the caller resolves ` +
				`deps.vectorStoreResolver with the canonical-home resolver as its documented ` +
				`default) — restoring ref-style blocks without one would materialize a graph ` +
				`with no vectors and say nothing.`,
		);
		return;
	}
	// ⟪R-P2-1⟫ the fidelity gate arrives INJECTED (a function with runDeclaredFidelityGate's
	// signature). Both in-module callers resolve it from deps with the REAL gate as the
	// documented default, so production is byte-unchanged; the hermetic suites inject a
	// SELF-ANNOUNCING stub (the real gate spawns `docker inspect` against a live container,
	// which no hermetic double has — the wiring gap that silently broke test-build/test-replay
	// from R-1's landing until 2026-08-03). An absent runner is REFUSED, never defaulted here:
	// this function cannot know which caller forgot it.
	if (typeof fidelityGateRunner !== 'function') {
		callback(
			`materialize failed: a fidelityGateRunner is REQUIRED (the caller resolves ` +
				`deps.fidelityGateRunner with the real R-1 gate as its documented default) — ` +
				`an unstated gate would be indistinguishable from a passed one.`,
		);
		return;
	}
	// ⟪RT-13⟫ the round-trip stage arrives INJECTED with an explicit spec, same discipline as
	// the fidelity gate: both in-module callers supply runner + spec (-build composes a 'build'
	// spec from the recipe and the descriptor roster; -replay passes 'replayNotApplicable', a
	// VISIBLE non-run per R-WO-19). Absence is REFUSED, never defaulted — a skipped stage must
	// be indistinguishable from nothing, and it is the runner that makes every disposition loud.
	// ⟪graphSelfDoc Phase 5⟫ the recipe is READ from the store and cannot be reconstructed from the
	// graph, so finishing without a reader would produce a graph documenting everything EXCEPT how it
	// was built. Refused by name here rather than deep inside the verb.
	if (!storeReader || typeof storeReader.getManifest !== 'function') {
		callback(
			`materialize failed: a storeReader exposing getManifest is REQUIRED (graphSelfDoc Phase 5) — ` +
				`the manifest recipe is read from the store, not derived from the graph.`,
		);
		return;
	}

	if (typeof roundTripStageRunner !== 'function' || !roundTripStageSpec) {
		callback(
			`materialize failed: a roundTripStageRunner AND a roundTripStageSpec are REQUIRED ` +
				`(build composes the stage spec from the recipe; replay passes ` +
				`'replayNotApplicable') — an unstated round-trip stage would be indistinguishable ` +
				`from a run one (RT-13.3).`,
		);
		return;
	}
	replay.create({ purpose: 'materialize' }, (createError, goldEval) => {
		if (createError) {
			callback(`materialize failed: creating the eval golden: ${createError}`);
			return;
		}
		replay.init({ inGraph: goldEval, schemaBlocks: resolvedSchemaBlocks, storeResolver }, (initError, initReport) => {
			if (initError) {
				replay.delete(goldEval, (deleteErr) => {
					callback(
						deleteErr
							? `materialize failed: loading ${resolvedSchemaBlocks.length} schema block(s): ${initError} ` +
									`(and the eval golden '${goldEval.graphName}' also failed to dispose and is leaking: ${deleteErr})`
							: `materialize failed: loading ${resolvedSchemaBlocks.length} schema block(s): ${initError}`,
					);
				});
				return;
			}
			if (!initReport || typeof initReport.legacyStringIntegerTotal !== 'number' || typeof initReport.legacyStringIntegerCountBySource !== 'object') {
				callback(`materialize failed: replay.init reported no legacyStringIntegerTotal / legacyStringIntegerCountBySource (the eval golden '${goldEval.graphName}' is left for inspection)`);
				return;
			}
			// ⟪campaign P3, VIOLET_VALLEY ruling B⟫ string values under declared-integer names are admitted at replay (historical
			// blocks must replay) but never silently: the run report names their count per block, on the materialize line (one
			// line per phase — test-build reads the phase sequence off these lines). A fresh build shows 0.
			const legacyStringIntegerText = initReport.legacyStringIntegerTotal > 0
				? ` (${Object.keys(initReport.legacyStringIntegerCountBySource).map((sourceLabel) => `legacy string, block ${sourceLabel}: ${initReport.legacyStringIntegerCountBySource[sourceLabel]}`).join('; ')})`
				: '';
			xLog.status(`  [materialize] -> ${goldEval.boltUrl}; legacy string integers: ${initReport.legacyStringIntegerTotal}${legacyStringIntegerText}`);
			// R-1: the product is not a product until it round-trips. The graph is NOT deleted on
			// failure -- an operator needs to inspect the thing that failed.
			fidelityGateRunner(
				{
					xLog,
					graphName: goldEval.graphName,
					standardTokens,
					commandLineParameters,
				},
				(fidelityError, fidelityAttestation) => {
					if (fidelityError) {
						callback(fidelityError);
						return;
					}
					// ⟪lane R, 2026-10-05; FINDING 5-A⟫ the runner REPORTS which success happened (skipped → notRun, genuine
					// pass → pass, loss allowed → passWithAllowedLoss), and that report IS the fidelity row. A runner that
					// succeeds without one is REFUSED by name: the row would have to be guessed, which is the defect this closes.
					const fidelityAttestationFault = fidelityAttestationFaultFor(fidelityAttestation);
					if (fidelityAttestationFault) {
						callback(`materialize failed: ${fidelityAttestationFault}`);
						return;
					}
					// ⟪RT-13.2⟫ the round-trip stage — the LAST act before success, against the
					// finished product over bolt. Every schema block is already content-addressed
					// and persisted; the stage holds no write channel to any build artifact (its
					// writes are confined to the stage output directory). On stage failure the
					// graph is NOT deleted — same posture as R-1: an operator needs to inspect
					// the thing that failed.
					roundTripStageRunner(
						{ stageSpec: roundTripStageSpec, containerHandle: goldEval, xLog },
						(roundTripStageError, roundTripStageReport) => {
							if (roundTripStageError) {
								callback(roundTripStageError);
								return;
							}
							// ============================================================================
							// ⟪graphSelfDoc Phase 5⟫ THE SINGLE finish CALL — the graph documents itself.
							// ============================================================================
							// It runs LAST, after fidelity and round-trip have validated PURE REPLAYED
							// CONTENT; finish's own verifications cover the metadata it adds. THE LEAK
							// INVARIANT HOLDS BY CONSTRUCTION HERE: this is the materialize tail, and no
							// harvest path reaches it — Phase A/C never call materialize.
							//
							// gateResults is ASSEMBLED HERE, where the knowledge lives. build.js learns
							// "run finish at materialize" and nothing about how any finisher works.
							//
							// THE ROUND-TRIP ROW IS READ FROM THE ARTIFACT, never composed: the runner
							// distinguishes its own outcomes (an error is returned as an error; a non-run
							// reports stageRan false WITH a disposition), so each branch below is a fact
							// the runner stated rather than an inference from silence.
							const roundTripRow = roundTripRowFor(roundTripStageReport);
							// ⟪campaign P2, W-A-11⟫ the embeddingCoverage row: the census over the materialised graph, before finish
							embeddingCoverageGateRunner({ containerHandle: goldEval, schemaBlockTextList: resolvedSchemaBlocks, xLog }, (coverageError, embeddingCoverageRow) => {
							if (coverageError) {
								callback(`materialize failed: ${coverageError}`);
								return;
							}
							// ⟪campaign P2, W-C-21⟫ the forgeCensus row: the forge's own counts against the materialised graph
							forgeCensusGateRunner({ containerHandle: goldEval, forgeCensusSpec, xLog }, (forgeCensusError, forgeCensusRow) => {
							if (forgeCensusError) {
								callback(`materialize failed: ${forgeCensusError}`);
								return;
							}

							// ⟪educoreOntologyForge P6⟫ the ontology's shapes over the materialised graph: one row per shape (attest-only)
							ontologyShapesGateRunner({ containerHandle: goldEval, ontologyShapesSpec, reportDirPath: finishReportFilePath === null ? null : path.dirname(finishReportFilePath), xLog }, (ontologyShapesError, ontologyShapeRowList) => {
							if (ontologyShapesError) {
								callback(`materialize failed: ${ontologyShapesError}`);
								return;
							}

							const gateResultList = [fidelityAttestation, roundTripRow, embeddingCoverageRow, forgeCensusRow];
							// ⟪educoreOntologyForge P6⟫ the shape rows join the list here, after it is made (the line above is a fault-injection anchor)
							ontologyShapeRowList.forEach((oneShapeRow) => gateResultList.push(oneShapeRow));
							// THE FIDELITY ROW IS THE RUNNER'S OWN REPORT (lane R, 2026-10-05; FINDING 5-A of
							// 2026-09-01 closed). From 2026-09-01 until then there was NO fidelity row, by ruling:
							// the runner's `callback('')` was reachable from three states the call site could not
							// tell apart (skipped, genuine pass, loss allowed under --allowFidelityLoss), so a
							// derived pass would have been a guess and the row read notRun on every build. The
							// runner now says which, and the row is passed through as it said it.
							replay.finish(
								{
									inGraph: goldEval,
									manifestRefId: manifestId,
									storeReader,
									gateResults: gateResultList,
									frameworkFingerprintList,
								},
								(finishError, finishReport) => {
									if (finishError) {
										// NOT deleted — same posture as R-1 and the stage: an operator needs to
										// inspect the thing that failed, and a finish refusal means the graph is
										// NOT the product it claims to be.
										callback(finishError);
										return;
									}
									// ⟪campaign P2, W-A-8⟫ the finish report reaches the build log, and the run directory when there is one
									const { lineList: finishLogLineList } = finishReportLogLinesFor(finishReport);
									finishLogLineList.forEach((oneLine) => xLog.status(`  ${oneLine}`));
									if (finishReportFilePath !== null) {
										fs.mkdirSync(path.dirname(finishReportFilePath), { recursive: true });
										fs.writeFileSync(finishReportFilePath, `${JSON.stringify(finishReport, null, '\t')}\n`);
										xLog.status(`  [finish] the whole finish report -> ${finishReportFilePath}`);
										const gateAttestationRowsFilePath = path.join(path.dirname(finishReportFilePath), GATE_ATTESTATION_ROWS_FILE_NAME);
										fs.writeFileSync(gateAttestationRowsFilePath, `${JSON.stringify(gateAttestationRowsDocumentFor({ gateResultList, manifestId, buildRecipeHash }), null, '\t')}\n`);
										xLog.status(`  [finish] the gate rows -> ${gateAttestationRowsFilePath}`);
									}
									const failedGateRefusal = failedGateRefusalFor({ gateResultList, manifestId, graphName: goldEval.graphName });
									if (failedGateRefusal) {
										callback(failedGateRefusal);
										return;
									}
									// NOT deleted — this graph is the product. roundTripSummaryPath rides
									// the result only when the stage wrote a summary (a -replay's visible
									// non-run writes nothing), so the -goldEvalCheck evidence is findable
									// from the build report itself. ⟪forgeClean CLEAN⟫ RETAINED, so replayManager's exit
									// watchdog leaves it: every other scratch graph of this run dies with the process.
									replay.retain(goldEval, (retainError) => {
									if (retainError) {
										callback(`materialize failed: retaining the eval golden '${goldEval.graphName}': ${retainError}`);
										return;
									}
									callback('', {
										manifestId,
										boltUrl: goldEval.boltUrl,
										memberCount,
										...(roundTripStageReport && roundTripStageReport.summaryFilePath
											? { roundTripSummaryPath: roundTripStageReport.summaryFilePath }
											: {}),
										// ⟪graphSelfDoc Phase 5⟫ the finish report rides out so the build's own
										// output names what was written and that the invariant was re-verified.
										passportElementId: finishReport.passportElementId,
										finishWriteCount: finishReport.writeCount,
										finishXorVerified: finishReport.xorVerified,
										finishApplied: finishReport.applied.map((oneEntry) => oneEntry.name),
									});
									});
								},
							);
							});
							});
							});
						},
					);
				},
			);
		});
	});
};

// resolveVectorize — the spend knob, made an operator switch (Item 11). Precedence: an explicit
// deps.vectorize (the orchestrator's/test's injected boolean) wins; absent, --vectorize is read
// through the production optional reader with a DOCUMENTED default of true. The normal gold build
// vectorizes, so true is the right default AND it is stated in -help — which is exactly what
// polyArch2 §6 permits for a legitimately-optional input. A supplied-but-non-boolean deps.vectorize
// and a typed-but-invalid --vectorize=no are both refused BY NAME rather than silently corrected.
// Returns { value } or { error }; no throw, so build() routes a refusal through its callback.
const resolveVectorize = (deps) => {
	if (deps.vectorize !== undefined) {
		if (typeof deps.vectorize !== 'boolean') {
			return {
				error:
					`graphBuilder build: deps.vectorize must be a boolean when supplied, got ` +
					`${typeof deps.vectorize} (${JSON.stringify(deps.vectorize)}). It was NOT corrected to a default.`,
			};
		}
		return { value: deps.vectorize };
	}
	const commandLineParameters =
		(process.global && process.global.commandLineParameters) || { values: {}, switches: {} };
	return readOptionalBooleanValue({
		name: 'vectorize',
		commandLineParameters,
		moduleName: 'graphBuilder -build',
		whatItControls: 'whether -build spends real Voyage embedding credit (the normal gold build vectorizes)',
		defaultValue: true,
	});
};

// resolveEmbeddingCacheFilePath — the vector cache this build's embedder reads and writes. W-C-11 (2026-10-06): the
// ORCHESTRATOR resolves it (actions.js STORE_FAMILY_RESOLUTION_TABLE: --embeddingCacheFilePath, else [stores]
// vectorCacheFilePath, the one shared cache; the file must exist unless --createStore=true) and hands it down as
// deps.embeddingCacheFilePath: a path, or the BOOLEAN false that disables the cache. This function no longer reads the
// command line: it used to pass '--embeddingCacheFilePath=false' through as the STRING 'false', which the embedder
// (embedding-client.js, cachingEnabled) does not treat as off, so the cache was written to a file named 'false'.
// A hermetic caller that hands no value keeps the single-file rule: the OPENED support store is the cache.
const resolveEmbeddingCacheFilePath = (deps, { supportStoreFilePath } = {}) => {
	if (deps.embeddingCacheFilePath !== undefined) {
		return deps.embeddingCacheFilePath;
	}
	return supportStoreFilePath;
};

// resolveRebridge — the INFERENCE spend knob (design §5.5), an operator switch with the same §6 discipline
// as resolveVectorize. A normal -build MATERIALIZES from whatever frozen decision blocks exist (zero LLM,
// zero Voyage); --rebridge (SCOPED) is the only thing that RUNS the inference pre-pass to produce/refresh a
// pair's frozen block. Precedence: an explicit deps.rebridge (the orchestrator's/test's injected scope) wins;
// absent, --rebridge is read from the command line. The DOCUMENTED default is NONE (no pair rebridges — a
// plain build never silently spends; a pair with no frozen block simply has no inferred edges). Scope values:
// an array of source tokens (['ctdl']), the string 'all', or absent/empty (none). A supplied-but-wrong-typed
// deps.rebridge is refused BY NAME rather than silently corrected. Returns { value } (a normalized scope:
// 'all' | string[] ) or { error }; no throw, so build() routes a refusal through its callback.
// ⟪deep review 2026-11-21, Build 2, F-2 sibling⟫ a token list is refused, by name, when a token is blank (it used to be
// filtered out silently, so --rebridge=ctdl, read as ctdl) or names the same source twice (matching is case-insensitive,
// so EDFI and edfi are the same token). Shared by both channels, the injected deps.rebridge included.
const rebridgeTokenListRefusal = (tokenList) => {
	if (tokenList.some((oneToken) => `${oneToken}`.trim() === '')) {
		return `graphBuilder build: --rebridge carries a blank token (${JSON.stringify(tokenList)}). It was NOT filtered out: name each source once, comma-separated (--rebridge=<token>[,<token>...]).`;
	}
	const lowerTokenList = tokenList.map((oneToken) => `${oneToken}`.trim().toLowerCase());
	const duplicatedToken = lowerTokenList.find((oneToken, tokenIndex) => lowerTokenList.indexOf(oneToken) !== tokenIndex);
	if (duplicatedToken !== undefined) {
		return `graphBuilder build: --rebridge names '${duplicatedToken}' twice (${JSON.stringify(tokenList)}). Name each source once; a repeat is refused rather than collapsed, because it is usually a typo for a source that was meant.`;
	}
	return '';
};
const resolveRebridge = (deps) => {
	if (deps.rebridge !== undefined) {
		if (deps.rebridge === 'all') {
			return { value: deps.rebridge };
		}
		if (Array.isArray(deps.rebridge)) {
			const injectedRefusal = rebridgeTokenListRefusal(deps.rebridge);
			return injectedRefusal ? { error: injectedRefusal } : { value: deps.rebridge };
		}
		return {
			error:
				`graphBuilder build: deps.rebridge must be an array of source tokens or the string 'all' when ` +
				`supplied, got ${typeof deps.rebridge} (${JSON.stringify(deps.rebridge)}). It was NOT corrected ` +
				`to a default.`,
		};
	}
	// deps.commandLineParameters is the hermetic seam its sibling resolvers already take; production passes none
	const commandLineParameters =
		deps.commandLineParameters || (process.global && process.global.commandLineParameters) || { values: {}, switches: {} };
	const scopeValues = (commandLineParameters.values || {}).rebridge;
	if (scopeValues === undefined) {
		return { value: [] };
	}
	if (!Array.isArray(scopeValues)) {
		// the entry (operator-input.js) refuses a bare --rebridge first; this is the second line, and it used to be a TypeError
		return { error: `graphBuilder build: --rebridge was given with no value (${JSON.stringify(scopeValues)}). Give --rebridge=all or --rebridge=<token>[,<token>...], or leave it out.` };
	}
	// --rebridge=all OR --rebridge=ctdl,lif (comma-separated is the ONE list form). A REPEATED --rebridge=ctdl --rebridge=lif
	// was never honoured: qtools-parse-command-line keeps only the last (code fact, deepReview-112126/pass2/T0 1.1), and the
	// entry now refuses any repeated flag by name. Absent -> [] (none).
	const tokens = scopeValues
		.reduce((soFar, oneValue) => soFar.concat(`${oneValue}`.split(',')), [])
		.map((oneToken) => oneToken.trim());
	const tokenListRefusal = rebridgeTokenListRefusal(tokens);
	if (tokenListRefusal) {
		return { error: tokenListRefusal };
	}
	if (tokens.some((oneToken) => oneToken.toLowerCase() === 'all')) {
		return { value: 'all' };
	}
	return { value: tokens };
};

// resolveConfirmJudgedBaseChange — ⟪Build 22 part 2, D18⟫ the bridges whose CHANGED judged base the operator confirms as
// harmless for this run (--confirmJudgedBaseChange=<bridgeName>[,...]): their frozen blocks replay onto the new base, and the
// build log names each confirmation, the two ids and who ran the build. Same channels and discipline as resolveRebridge: an
// injected deps.confirmJudgedBaseChange (an array) wins; a blank or repeated name is refused; a name this recipe does not
// bridge is refused by confirmJudgedBaseChangeRefusalFor below, never ignored. Absent -> [] (nothing confirmed).
const resolveConfirmJudgedBaseChange = (deps) => {
	const commandLineParameters =
		deps.commandLineParameters || (process.global && process.global.commandLineParameters) || { values: {}, switches: {} };
	const typedValues = deps.confirmJudgedBaseChange !== undefined ? deps.confirmJudgedBaseChange : (commandLineParameters.values || {}).confirmJudgedBaseChange;
	if (typedValues === undefined) {
		return { value: [] };
	}
	if (!Array.isArray(typedValues)) {
		return { error: `graphBuilder build: --confirmJudgedBaseChange was given with no value (${JSON.stringify(typedValues)}). Give --confirmJudgedBaseChange=<bridgeName>[,<bridgeName>...], or leave it out.` };
	}
	const bridgeNameList = typedValues.reduce((soFar, oneValue) => soFar.concat(`${oneValue}`.split(',')), []).map((oneName) => oneName.trim());
	if (bridgeNameList.some((oneName) => oneName === '')) {
		return { error: `graphBuilder build: --confirmJudgedBaseChange carries a blank bridge name (${JSON.stringify(typedValues)}). Name each bridge once, comma-separated.` };
	}
	const repeatedName = bridgeNameList.find((oneName, nameIndex) => bridgeNameList.indexOf(oneName) !== nameIndex);
	if (repeatedName !== undefined) {
		return { error: `graphBuilder build: --confirmJudgedBaseChange names '${repeatedName}' twice. Name each bridge once.` };
	}
	return { value: bridgeNameList };
};
const confirmJudgedBaseChangeRefusalFor = ({ confirmedBridgeNameList, bridgeList }) => {
	const recipeBridgeNameList = bridgeList.map((oneBridge) => oneBridge.bridge).filter((oneName) => typeof oneName === 'string').sort();
	const unknownName = confirmedBridgeNameList.find((oneName) => recipeBridgeNameList.indexOf(oneName) === -1);
	if (unknownName !== undefined) {
		return `graphBuilder build: --confirmJudgedBaseChange names '${unknownName}', which is not a bridge of this recipe (its bridges: ${recipeBridgeNameList.join(', ')}). It was NOT ignored.`;
	}
	return '';
};

// resolveApproveStaleHitReask — ⟪F-4, Build 3, ruled by STAID_HYACINTH 2026-11-30⟫ the operator's approval to re-ask a bridge's
// STALE cache hits (a cached judgment whose chosen card is not in today's rendered pool), which are paid calls:
// --approveStaleHitReask=<bridgeName>:<count>[,<bridgeName>:<count>...]. The bridge framework's pre-pass counts and prices each
// bridge's stale hits before any paid call and refuses unless the approved count is EXACTLY what it found. Same channels and
// discipline as resolveConfirmJudgedBaseChange: an injected deps.approveStaleHitReask (an array) wins; a blank, malformed or
// repeated entry is refused by name. Absent -> {} (nothing approved).
const APPROVE_STALE_HIT_REASK_ENTRY_RE = /^([^:\s]+):([1-9][0-9]*)$/;
const resolveApproveStaleHitReask = (deps) => {
	const commandLineParameters =
		deps.commandLineParameters || (process.global && process.global.commandLineParameters) || { values: {}, switches: {} };
	const typedValues = deps.approveStaleHitReask !== undefined ? deps.approveStaleHitReask : (commandLineParameters.values || {}).approveStaleHitReask;
	if (typedValues === undefined) {
		return { value: {} };
	}
	if (!Array.isArray(typedValues)) {
		return { error: `graphBuilder build: --approveStaleHitReask was given with no value (${JSON.stringify(typedValues)}). Give --approveStaleHitReask=<bridgeName>:<count>[,<bridgeName>:<count>...], or leave it out.` };
	}
	const entryTextList = typedValues.reduce((soFar, oneValue) => soFar.concat(`${oneValue}`.split(',')), []).map((oneEntry) => oneEntry.trim());
	const approvalCountByBridgeName = {};
	for (let entryIndex = 0; entryIndex < entryTextList.length; entryIndex += 1) {
		const entryMatch = APPROVE_STALE_HIT_REASK_ENTRY_RE.exec(entryTextList[entryIndex]);
		if (entryMatch === null) {
			return { error: `graphBuilder build: --approveStaleHitReask entry '${entryTextList[entryIndex]}' is not <bridgeName>:<count> with a positive whole count (${JSON.stringify(typedValues)}). The count is the exact number of stale hits the refusal named.` };
		}
		if (Object.prototype.hasOwnProperty.call(approvalCountByBridgeName, entryMatch[1])) {
			return { error: `graphBuilder build: --approveStaleHitReask names '${entryMatch[1]}' twice. Name each bridge once.` };
		}
		approvalCountByBridgeName[entryMatch[1]] = Number(entryMatch[2]);
	}
	return { value: approvalCountByBridgeName };
};
// approveStaleHitReaskRefusalFor — '' or why the approval cannot be used: a bridge this recipe does not have, a bridge this run does
// not re-judge (no active --rebridge scope reaches it), or --useDebugJudge (it reads no cache). Never ignored.
const approveStaleHitReaskRefusalFor = ({ approvalCountByBridgeName, bridgeList, rebridgeScope, debugJudgeRule }) => {
	const approvedBridgeNameList = Object.keys(approvalCountByBridgeName);
	if (approvedBridgeNameList.length === 0) {
		return '';
	}
	if (debugJudgeRule) {
		return `graphBuilder build: --approveStaleHitReask was given with --useDebugJudge='${debugJudgeRule}': the debug judge never reads the judgment cache, so it has no stale hits to re-ask. Pass one or the other.`;
	}
	const recipeBridgeNameList = bridgeList.map((oneBridge) => oneBridge.bridge).filter((oneName) => typeof oneName === 'string').sort();
	const unknownName = approvedBridgeNameList.find((oneName) => recipeBridgeNameList.indexOf(oneName) === -1);
	if (unknownName !== undefined) {
		return `graphBuilder build: --approveStaleHitReask names '${unknownName}', which is not a bridge of this recipe (its bridges: ${recipeBridgeNameList.join(', ')}). It was NOT ignored.`;
	}
	const unjudgedName = approvedBridgeNameList.find((oneName) => !bridgeList.some((oneBridge) => oneBridge.bridge === oneName && pairInRebridgeScope(rebridgeScope, oneBridge)));
	if (unjudgedName !== undefined) {
		return `graphBuilder build: --approveStaleHitReask names '${unjudgedName}', but no --rebridge scope of this run re-judges it, so the approval would sit idle. Name what to rebridge, or drop the approval.`;
	}
	return '';
};

// pairInRebridgeScope — is THIS pairing to run the inference pre-pass? The scope match happens HERE, where
// the recipe pair is known, not guessed inside the plugin (§6 no-silent-default). 'all' rebridges every pair;
// an array rebridges a pair whose source token is named (case-insensitive). ⟪zeroBacklog B3, ruling Q-B3-1⟫ A PAIR
// token <source>:<hub> rebridges only the pairing of that source with that hub (the expanded recipe bridge carries
// its hub), so a source paired with two hubs can be judged toward one while the other's frozen block materialises
// untouched; a bare token keeps its meaning (every pairing of that source). rebridgeScopeRefusalFor checks the pair
// tokens against the recipe before anything runs. This file is OUTSIDE the decision blocks' frameworkFingerprint
// (code fact: decisionBlock.js FINGERPRINT_ROOT_LIST names lib/bridge-framework and the bridge-maker app only), so
// this scope moves no block id.
const REBRIDGE_PAIR_TOKEN_SEPARATOR = ':';
const rebridgePairPartListOf = (oneToken) => `${oneToken}`.toLowerCase().split(REBRIDGE_PAIR_TOKEN_SEPARATOR);
const pairInRebridgeScope = (rebridgeScope, bridge) => {
	if (rebridgeScope === 'all') {
		return true;
	}
	if (!Array.isArray(rebridgeScope) || rebridgeScope.length === 0) {
		return false;
	}
	const source = `${bridge.source}`.toLowerCase();
	const hub = `${bridge.hub}`.toLowerCase();
	return rebridgeScope.some((oneToken) => {
		const partList = rebridgePairPartListOf(oneToken);
		return partList.length === 1 ? partList[0] === source : partList[0] === source && partList[1] === hub;
	});
};

// rebridgeScopeRefusalFor — '' or the refusal for a token the recipe cannot honour: a BARE token naming no source of the
// recipe (⟪deep review 2026-11-21, Build 2⟫ it used to be admitted and rebridge nothing, silently), or a pair token that is
// malformed (not exactly <source>:<hub>, both non-empty), names a hub the recipe does not mint, or names no bridge of the
// recipe. 'all' and the empty scope are admitted.
const rebridgeScopeRefusalFor = ({ rebridgeScope, bridgeList, hubTokenList }) => {
	if (!Array.isArray(rebridgeScope)) {
		return '';
	}
	const recipeSourceTokenList = bridgeList
		.map((oneBridge) => `${oneBridge.source}`.toLowerCase())
		.filter((oneSource, sourceIndex, sourceList) => sourceList.indexOf(oneSource) === sourceIndex)
		.sort();
	const unknownBareToken = rebridgeScope.find((oneToken) => `${oneToken}`.indexOf(REBRIDGE_PAIR_TOKEN_SEPARATOR) === -1 && recipeSourceTokenList.indexOf(`${oneToken}`.toLowerCase()) === -1);
	if (unknownBareToken !== undefined) {
		return `graphBuilder build: --rebridge token '${unknownBareToken}' names no source of this recipe, so it would rebridge nothing (its sources: ${recipeSourceTokenList.join(', ')}). It was NOT ignored.`;
	}
	const pairTokenList = rebridgeScope.filter((oneToken) => `${oneToken}`.indexOf(REBRIDGE_PAIR_TOKEN_SEPARATOR) !== -1);
	for (let tokenIndex = 0; tokenIndex < pairTokenList.length; tokenIndex++) {
		const oneToken = pairTokenList[tokenIndex];
		const partList = rebridgePairPartListOf(oneToken);
		if (partList.length !== 2 || partList[0] === '' || partList[1] === '') {
			return `graphBuilder build: --rebridge token '${oneToken}' is not <source>:<hub> (a bare <source> scopes every pairing of that source). It was NOT corrected.`;
		}
		const lowerHubTokenList = hubTokenList.map((oneHubToken) => `${oneHubToken}`.toLowerCase());
		if (lowerHubTokenList.indexOf(partList[1]) === -1) {
			return `graphBuilder build: --rebridge token '${oneToken}' names hub '${partList[1]}', which the recipe does not mint (its hubs: ${hubTokenList.join(', ')}).`;
		}
		if (!bridgeList.some((oneBridge) => pairInRebridgeScope([oneToken], oneBridge))) {
			return `graphBuilder build: --rebridge token '${oneToken}' names no bridge of this recipe, so it would rebridge nothing. Name a pairing the recipe composes.`;
		}
	}
	return '';
};

// rebridgeScopeIsActive — does the resolved scope mean a real --rebridge is happening this run (as opposed
// to a plain build that only MATERIALIZES frozen blocks)? 'all' or a non-empty token array is active; an
// empty array (the documented default, §5.5) is not.
const rebridgeScopeIsActive = (rebridgeScope) =>
	rebridgeScope === 'all' || (Array.isArray(rebridgeScope) && rebridgeScope.length > 0);

// resolveDebugJudge — WHICH judge answers this run, an operator switch with the same §6 discipline as
// resolveVectorize/resolveRebridge. --useDebugJudge names a RULE from debugJudge's register (tqii,
// 2026-08-10), NOT a list of standards: SCOPING REMAINS --rebridge's job, and one judge serves the
// whole run ("I have no intention of allowing different standards to use different debugging
// judges"). Precedence: an explicit deps.useDebugJudge (orchestrator/test injection) wins; absent,
// the command line is read; absent entirely -> null, meaning the REAL reranker. A second argument
// may supply the command line explicitly (the test seam; production passes nothing).
//   --useDebugJudge            (bare, no value) -> the register's documented DEFAULT_RULE
//   --useDebugJudge=abstain    -> that rule, matched CASE-INSENSITIVELY
//   --useDebugJudge=nonsense   -> REFUSED BY NAME, listing the registered rules. Never a fallback.
// Returns { value } (a rule name or null) or { error }; no throw, so build() routes a refusal
// through its callback.
const resolveDebugJudge = (deps, injectedCommandLineParameters) => {
	const registeredNames = judgeProviderRegistryLib.DEBUG_JUDGE_RULE_NAME_LIST;
	const nameOrRefusal = (rawValue) => {
		const wanted = `${rawValue}`.trim();
		if (wanted === '') {
			return { value: judgeProviderRegistryLib.DEBUG_JUDGE_DEFAULT_RULE_NAME };
		}
		const matched = registeredNames.find(
			(oneName) => oneName.toLowerCase() === wanted.toLowerCase(),
		);
		if (!matched) {
			return {
				error:
					`graphBuilder build: --useDebugJudge='${wanted}' names no registered debug judge rule. ` +
					`Registered rules are: ${registeredNames.join(', ')}. It was NOT corrected to a default — ` +
					`a misspelled rule must refuse rather than silently become another rule.`,
			};
		}
		return { value: matched };
	};

	if (deps.useDebugJudge !== undefined) {
		if (deps.useDebugJudge === null || deps.useDebugJudge === false) {
			return { value: null };
		}
		if (typeof deps.useDebugJudge !== 'string') {
			return {
				error:
					`graphBuilder build: deps.useDebugJudge must be a rule-name string (or null) when supplied, ` +
					`got ${typeof deps.useDebugJudge} (${JSON.stringify(deps.useDebugJudge)}). It was NOT ` +
					`corrected to a default.`,
			};
		}
		return nameOrRefusal(deps.useDebugJudge);
	}

	// injectedCommandLineParameters — the TEST seam, and the same componentOverrides idiom llmClient
	// uses for postOnce. process.global.commandLineParameters is sealed NON-WRITABLE on purpose (the
	// real command line must not be mutable at run time), so a hermetic gate is given its own object
	// here rather than swapping process.global out from under the process — which would mutate shared
	// state and leave it clobbered if an assertion threw. PRODUCTION PASSES NOTHING and reads exactly
	// what it always read.
	const commandLineParameters =
		injectedCommandLineParameters ||
		(process.global && process.global.commandLineParameters) || { values: {}, switches: {} };
	const values = (commandLineParameters.values && commandLineParameters.values.useDebugJudge) || undefined;
	const switched = !!(commandLineParameters.switches && commandLineParameters.switches.useDebugJudge);
	if (values === undefined && !switched) {
		return { value: null };
	}
	// Present with no value (bare --useDebugJudge, which qtools parses to an empty array, or a bare
	// switch) means "the default rule" rather than a guess about which rule was meant.
	const firstValue = (values || [])[0];
	return nameOrRefusal(firstValue === undefined ? '' : firstValue);
};

// resolveReuseForgedBlocks — the OPT-IN for retrieving an already-forged base block instead of
// forging it again. ⟪Item 4, tqii 2026-08-11⟫ "revise the control system in graphBuilder so it
// retrieves and instantiates the base schema block for a standard instead of forging it. Then it
// passes to the bridgeMaker as normal."
//
// ⚠ WHY THIS IS OPT-IN AND WILL STAY OPT-IN. Reuse resolves a block by SUBJECT — a name, a slot —
// which deliberately bypasses the content addressing that protects every other identity in this
// system. Change a forge's code, rebuild, and a reusing run hands you YESTERDAY'S BLOCK with no
// signal that anything was skipped. That is a correctness trap wearing a performance improvement's
// clothes, and the only honest place for it is behind a switch an operator typed. Measured cost of
// what it skips, on cedsLifGeneric 2026-08-11: parse+embed ~25s, the Docker load+harvest ~100s.
const resolveReuseForgedBlocks = (deps, injectedCommandLineParameters) => {
	if (deps.reuseForgedBlocks !== undefined) {
		if (typeof deps.reuseForgedBlocks !== 'boolean') {
			return {
				error:
					`graphBuilder build: deps.reuseForgedBlocks must be a boolean when supplied, got ` +
					`${typeof deps.reuseForgedBlocks}. It was NOT corrected to a default.`,
			};
		}
		return { value: deps.reuseForgedBlocks };
	}
	const commandLineParameters =
		injectedCommandLineParameters ||
		(process.global && process.global.commandLineParameters) || { values: {}, switches: {} };
	return readOptionalBooleanValue({
		name: 'reuseForgedBlocks',
		commandLineParameters,
		moduleName: 'graphBuilder -build',
		whatItControls:
			'whether -build RETRIEVES an already-forged standardBase block from the store instead of forging it again',
		defaultValue: false,
	});
};

// resolveSourceWindow — the DEBUG WINDOW over each bridge's source elements (tqii, 2026-08-10:
// "if I ask for SIF.StudentPersonals and say limit=10, I want only 10 of 214 elements processed...
// lets add --offset as well so we can skip around"). --limit=N / --offset=N, both OPTIONAL and both
// defaulting to ABSENT, which is an ordinary full run. Precedence matches the other operator knobs:
// an explicit deps value wins; absent, the command line is read; a second argument may supply the
// command line (the test seam — production passes nothing).
//
// PARSING AND REFUSAL LIVE IN lib/sourceWindow.js, not here, so the CLI and any programmatic caller
// refuse identically. This resolver only decides WHERE the values come from.
//
// THE WINDOW APPLIES TO BRIDGING ONLY. It narrows which SOURCE ELEMENTS a bridge judges; it does not
// limit forging, materialization, or anything else. A windowed run's frozen block is PARTIAL and its
// generation says so.
const resolveSourceWindow = (deps, injectedCommandLineParameters) => {
	const commandLineParameters =
		injectedCommandLineParameters ||
		(process.global && process.global.commandLineParameters) || { values: {}, switches: {} };
	const readOne = (name) => {
		if (deps[name] !== undefined) {
			return deps[name];
		}
		return ((commandLineParameters.values && commandLineParameters.values[name]) || [])[0];
	};
	const limit = readOne('limit');
	const offset = readOne('offset');
	// ⟪2026-09-10⟫ --subjectListFilePath=<absolute path to a JSON array of stableIds>. READ AND VALIDATED HERE,
	// eagerly, for the same reason the window is: a typo in a path must fail before a container is provisioned
	// and a forge runs, not forty minutes later. The FILE READ lives here rather than in sourceWindow.js because
	// that module is pure and is fingerprinted into every decision block; it receives the parsed array.
	const subjectListFilePath = readOne('subjectListFilePath');
	let subjectStableIdList;
	if (subjectListFilePath !== undefined && `${subjectListFilePath}`.trim() !== '') {
		const resolvedPath = `${subjectListFilePath}`.trim();
		if (!fs.existsSync(resolvedPath)) {
			return { error: `graphBuilder build: --subjectListFilePath names no file at '${resolvedPath}'. The named subject set is DATA on disk; declared-but-broken refuses the run rather than falling through to a full one.` };
		}
		let parsed;
		try {
			parsed = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
		} catch (parseError) {
			return { error: `graphBuilder build: --subjectListFilePath '${resolvedPath}' is not readable as JSON (${parseError.message}). Expected a flat array of stableId strings.` };
		}
		const shapeError = namedSetShapeErrorFor(parsed);
		if (shapeError) {
			return { error: `graphBuilder build: --subjectListFilePath '${resolvedPath}' — ${shapeError}` };
		}
		if ((limit !== undefined && `${limit}` !== '') || (offset !== undefined && `${offset}` !== '')) {
			return { error: `graphBuilder build: ${bothSelectorsRefusalText({ limit, offset })}` };
		}
		subjectStableIdList = parsed;
	}
	// Validate HERE as well as at apply time, so a malformed window fails BEFORE a container is
	// provisioned and a forge runs — the same eager-gate discipline a keyless --rebridge gets.
	const limitCheck = parsePositiveInteger({ value: limit, name: '--limit', minimum: 1 });
	if (limitCheck.error) {
		return { error: `graphBuilder build: ${limitCheck.error}` };
	}
	const offsetCheck = parsePositiveInteger({ value: offset, name: '--offset', minimum: 0 });
	if (offsetCheck.error) {
		return { error: `graphBuilder build: ${offsetCheck.error}` };
	}
	return { value: { limit: limitCheck.value, offset: offsetCheck.value, subjectStableIdList } };
};

// ⟪lane REFORGE, forgeClean R3/R4, 2026-10-08⟫ resolveJudgeCacheOnly — --judgeCacheOnly=true|false, read like --vectorize
// (documented default false; 'true'/'false' only; deps.judgeCacheOnly wins). TRUE means a rebridge may answer a judgment
// ONLY from the judgment cache: a MISS is refused by name instead of being asked of the live judge, so a rebuild meant
// to cost nothing cannot quietly spend, and the first miss it meets is named. Returns { value } or { error }.
const resolveJudgeCacheOnly = (deps, injectedCommandLineParameters) => {
	if (deps.judgeCacheOnly !== undefined) {
		if (typeof deps.judgeCacheOnly !== 'boolean') {
			return { error: `graphBuilder build: deps.judgeCacheOnly must be a boolean when supplied, got ${typeof deps.judgeCacheOnly} (${JSON.stringify(deps.judgeCacheOnly)}). It was NOT corrected to a default.` };
		}
		return { value: deps.judgeCacheOnly };
	}
	const commandLineParameters = injectedCommandLineParameters || (process.global && process.global.commandLineParameters) || { values: {}, switches: {} };
	return readOptionalBooleanValue({
		name: 'judgeCacheOnly',
		commandLineParameters,
		moduleName: 'graphBuilder -build',
		whatItControls: 'whether a judgment-cache MISS is refused by name instead of asked of the live judge (a zero-spend rebridge)',
		defaultValue: false,
	});
};

// judgeCacheOnlyRefusalFor — '' when the guard may run; else why it may not. Both refusals are the idle-flag shape this
// tree refuses (resolveInferenceConfig's --useDebugJudge refusals): a guard that can never fire must not look like one.
const judgeCacheOnlyRefusalFor = ({ judgeCacheOnly, rebridgeScope, debugJudgeRule }) => {
	if (!judgeCacheOnly) {
		return '';
	}
	if (!rebridgeScopeIsActive(rebridgeScope)) {
		return `graphBuilder build: --judgeCacheOnly=true was given but no --rebridge scope is active, so NO JUDGMENT IS ASKED and the guard would never fire. A plain build materializes frozen decision blocks and reads no judgment cache. Name what to rebridge, or drop the flag.`;
	}
	if (debugJudgeRule) {
		return `graphBuilder build: --judgeCacheOnly=true was given with --useDebugJudge='${debugJudgeRule}': the debug judge never reads or writes the judgment cache, so there is no cache to hold the run to. Pass one or the other.`;
	}
	return '';
};

// cacheOnlyJudgeClientFor — the constructed judge with rerank replaced by a refusal. judgeComponent.judgeOne calls rerank
// ONLY on a cache miss (a hit is served from the cache and re-verified without it), so the refusal fires exactly on a miss
// and never touches the network. model and every other field ride through unchanged: the cache key and the stamped
// identity are the real judge's.
const JUDGE_CACHE_ONLY_MISS_TAG = 'JUDGE CACHE MISS under --judgeCacheOnly=true';
const cacheOnlyJudgeClientFor = (judgeClient) =>
	Object.freeze({
		...judgeClient,
		rerank: (rerankRequest, rerankCallback) =>
			rerankCallback(`${JUDGE_CACHE_ONLY_MISS_TAG}: the judgment cache holds no answer for this question, so ${judgeClient.model} would have been asked live; refused by name, nothing spent`),
	});

// resolveInferenceConfig — assemble the inferred producer's run config, SELECTING the judge provider with
// the same §6 discipline as vectorize/rebridge. This is the real-vs-stub seam:
//   1. deps.inferenceConfig.llmClient present -> used AS-IS, and it WINS OVER THE CONFIG KEY SILENTLY.
//      The hermetic suite injects a deterministic STUB this way, so no real provider is ever constructed
//      under runAllTests (§3 hard line 2). An injected client together with a perfectly ordinary
//      [judgeProvider].judgeProviderName is the NORMAL test situation and must never be refused — only the
//      EXPLICIT --useDebugJudge override conflicts with an injection, and that refusal is kept below.
//   2. else, when the --rebridge scope is ACTIVE (a real reforge WILL run the pre-pass), CONSTRUCT the
//      selected provider THROUGH THE REGISTRY. Constructed ONLY when actually rebridging — a plain build
//      (empty scope) constructs nothing, and neither does a build that only materializes.
//   3. else (plain build, inactive scope) -> the config as given; the materialize path needs no judge.
//
// ⟪JOB 4, 2026-09-07⟫ THIS FUNCTION IS NOW ERROR-FIRST, and it had to become so. The Ollama provider's
// identity carries a model digest read from /api/tags at construction, and a digest can only be read over
// HTTP — so provider construction is callback-shaped for every row (DAWN_TOWER's JOB 3 ruling; the
// blocking-probe alternative was proposed and REFUSED). What used to answer { value } / { error } now calls
// back (errString, inferenceConfig). build() drives it as a taskList step and receives a CONSTRUCTED,
// VALIDATED provider — never a promise of one.
//
// ⟪JOB 4⟫ --useDebugJudge IS NOW AN OVERRIDE OF THE ONE CONFIG KEY, not a second path. It selects the
// registry's debug row and supplies its RULE; the row is otherwise reached exactly like any other. Both of
// its existing refusals are UNCHANGED and still fire BY NAME:
//   - --useDebugJudge with NO ACTIVE --rebridge SCOPE. Nothing would be judged, so the flag would sit idle
//     and the run would LOOK like it worked — the silent-no-op shape this tree refuses. It does NOT imply
//     --rebridge=all: a flag that quietly enables another flag is exactly what §6 forbids.
//   - --useDebugJudge TOGETHER WITH an injected deps.inferenceConfig.llmClient. Two judges were named for
//     one run; picking either silently would make the run's own report unreliable.
// A config key naming debug and an explicit --useDebugJudge are NOT a conflict — they are the same answer
// twice; the flag simply also supplies the rule.
const resolveInferenceConfig = (deps, rebridgeScope, debugJudgeRule, callback) => {
	const base = deps.inferenceConfig || {};
	const scopeIsActive = rebridgeScopeIsActive(rebridgeScope);
	// ⟪lane REFORGE⟫ --judgeCacheOnly: resolved and refused HERE, beside the --useDebugJudge refusals it mirrors, and applied
	// to whichever client this function hands back (an injected one included), so no path reaches the framework unguarded
	const judgeCacheOnlyResolution = resolveJudgeCacheOnly(deps, deps.commandLineParameters);
	if (judgeCacheOnlyResolution.error) {
		callback(judgeCacheOnlyResolution.error);
		return;
	}
	const judgeCacheOnlyRefusal = judgeCacheOnlyRefusalFor({ judgeCacheOnly: judgeCacheOnlyResolution.value, rebridgeScope, debugJudgeRule });
	if (judgeCacheOnlyRefusal) {
		callback(judgeCacheOnlyRefusal);
		return;
	}
	const guarded = (inferenceConfig) => (judgeCacheOnlyResolution.value ? { ...inferenceConfig, llmClient: cacheOnlyJudgeClientFor(inferenceConfig.llmClient) } : inferenceConfig);

	if (debugJudgeRule && !scopeIsActive) {
		callback(
			`graphBuilder build: --useDebugJudge='${debugJudgeRule}' was given but no --rebridge scope is ` +
				`active, so NOTHING WOULD BE JUDGED and the debug judge would never be called. A plain build ` +
				`MATERIALIZES frozen decision blocks and asks no judge at all. Name what to rebridge ` +
				`(--rebridge=all or --rebridge=<token>[,<token>...]); --useDebugJudge does not imply it.`,
		);
		return;
	}
	if (base.llmClient && debugJudgeRule) {
		callback(
			`graphBuilder build: --useDebugJudge='${debugJudgeRule}' was given AND an llmClient was injected ` +
				`through deps.inferenceConfig. Two judges are named for one run and there is no precedence rule ` +
				`— pass one or the other.`,
		);
		return;
	}
	if (base.llmClient || !scopeIsActive) {
		callback('', base.llmClient ? guarded(base) : base);
		return;
	}

	// THE ONE KEY. --useDebugJudge OVERRIDES it; otherwise it is read from
	// [judgeProvider].judgeProviderName in graphBuilder.ini. There is NO in-code default: getConfig answers
	// {} for a section that is absent, so an unset key arrives here as undefined and the registry refuses it
	// BY NAME, listing the providers it knows. That is the same discipline [stores] graphBuilderSupportFilePath
	// already carries in that file — config-supplied is not a code default, and deleting the line makes the
	// build refuse rather than quietly pick somewhere.
	// PRECEDENCE, and it is the SAME precedence resolveDebugJudge already uses for its own flag: an explicit
	// deps injection (orchestrator or test) wins; absent that, the config key governs. Note what is NOT here —
	// there is no `|| 'anthropic'`. getConfig answers {} for a section that is absent, so an unset key arrives
	// as undefined and is refused BY NAME by the registry, listing the providers it knows.
	const configuredProviderName =
		deps.judgeProviderName !== undefined
			? deps.judgeProviderName
			: process.global && process.global.getConfig
				? process.global.getConfig(judgeProviderRegistryLib.SELECTION_CONFIG_SECTION_NAME)[judgeProviderRegistryLib.SELECTION_CONFIG_KEY_NAME]
				: undefined;
	const selectedProviderName = debugJudgeRule ? judgeProviderRegistryLib.DEBUG_JUDGE_PROVIDER_NAME : configuredProviderName;

	// THE TEST SEAM, and it is ONE seam rather than the two this file used to carry. `deps.llmClientFactory`
	// is gone: it existed to let a suite substitute the Anthropic factory back when build.js required that
	// factory directly, and a per-provider factory override is exactly the second construction path this job
	// removes. What replaces it is the registry's OWN componentOverrides — the same idiom llmClient,
	// ollamaJudgeClient, kitLoader.buildKit and bridgeMaker.run already use — passed straight through. A suite
	// can double one provider's transport, point a row at a throwaway ini, or replace the row list entirely,
	// and every one of those goes through the SAME construction protocol the real run uses.
	const judgeConfigResolution = resolveJudgeProviderConfigFilePathByProviderName({ selectedProviderName, deps, getConfig: process.global && process.global.getConfig });
	if (judgeConfigResolution.error) {
		callback(`graphBuilder build: --rebridge is scoped active but the judge provider has no credentials ini: ${judgeConfigResolution.error}`);
		return;
	}
	judgeProviderRegistryLib.constructJudgeProvider(
		{
			providerName: selectedProviderName,
			debugJudgeRuleName: debugJudgeRule,
			configFilePathByProviderName: judgeConfigResolution.value,
			componentOverrides: deps.judgeProviderComponentOverrides || {},
		},
		(constructionError, judgeProvider) => {
			if (constructionError) {
				callback(
					`graphBuilder build: --rebridge is scoped active but the judge provider could not be ` +
						`constructed: ${constructionError}`,
				);
				return;
			}
			callback('', guarded({ ...base, llmClient: judgeProvider }));
		},
	);
};

const standardKey = (std) => `${std.token}@${std.version}`;

// ⟪campaign P3, W-C-6⟫ slugifyVersion MOVED to the vocabulary, beside baseSubject / relationshipSubject / parseBlockSubject:
// the one subject grammar has one home. Only a subject is slugged; the PRETTY version stays in blocks.version, the header
// (version, pairAVersion, pairBVersion) and the node.

// explicitVersionFrom — the resolved EXPLICIT version a persisted block carries in place of the recipe's
// floating 'current'. A KNOWN source gives the published version; source 'unknown' gives an honest
// 'unknown_<snapshotKey>' that names the concrete snapshot on disk rather than laundering a default into
// something that looks like a version. Derived from the forge report's snapshot-provenance triple.
const explicitVersionFrom = ({ versionSource, publishedVersion, snapshotKey }) =>
	versionSource === 'unknown' ? `unknown_${snapshotKey}` : `${publishedVersion}`;
// secondEndpointOf — the pairing's SECOND endpoint: the hub (mapping bridge) or the pairWith sibling
// (STRUCTURAL bridge), whichever the recipe named. ONE derivation, consumed by pairKey (the label) and the
// version-keyed subject composition below, so the two idioms can never drift.
const secondEndpointOf = (bridge) =>
	bridge.hub !== undefined
		? bridge.hub
		: bridge.pairWith !== undefined
			? bridge.pairWith
			: bridge.familyStandards !== undefined
				? 'family'
				: undefined;
// pairKey — the operator-facing pairing label. A hubless bridge that also names no pairWith degrades to
// '(structural)' only as a last resort (recipe validation refuses that shape upstream). This is what gives
// the CTDL family's two same-source structural entries DISTINCT labels: ctdl::ctdlasn and ctdl::ctdlqdata.
const pairKey = (bridge) => `${bridge.source}::${secondEndpointOf(bridge) || '(structural)'}`;

const isBlank = (value) => typeof value !== 'string' || value.trim() === '';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	(unusedDeps = {}) => {
const build = (recipe, deps, buildCallback) => {
	const { xLog, standardsDatabase } = deps;
	// ⟪spend ledger R1, 2026-10-21⟫ THE SPEND LEDGER rides the build's ONE exit. Once the run directory exists, every way out of
	// this build (success or failure) first writes <runDir>/spendLedger.json and appends the lifetime line, because a failed
	// build spent money too. Before the run directory exists nothing has been spent, and the exit is exactly what it was.
	const spendLedgerState = { spendPricer: null, lifetimeLedgerFilePath: null, runDirPath: null, buildRunStamp: null, buildStartedAtIso: null, bridgeSpendList: [], embeddingSpendRecordList: [] };
	const callback = (buildError, buildResult) => {
		if (spendLedgerState.runDirPath === null) {
			buildCallback(buildError, buildResult);
			return;
		}
		const ledgered = spendLedgerLib.spendLedgerFor({ recipeName: recipe.recipeName, buildRunStamp: spendLedgerState.buildRunStamp, buildStartedAtIso: spendLedgerState.buildStartedAtIso, storeDirPath: path.dirname(standardsDatabase.databaseFilePath || ''), bridgeSpendList: spendLedgerState.bridgeSpendList, embeddingSpendRecordList: spendLedgerState.embeddingSpendRecordList, spendPricer: spendLedgerState.spendPricer });
		const finishWith = (ledgerError) => {
			if (ledgerError) {
				buildCallback(buildError ? `${buildError} — and the spend ledger was not recorded: ${ledgerError}` : `graphBuilder build: the build finished but its spend ledger was not recorded: ${ledgerError}`, buildResult);
				return;
			}
			buildCallback(buildError, buildResult);
		};
		if (ledgered.error) {
			finishWith(ledgered.error);
			return;
		}
		spendLedgerLib.writeBuildSpendLedger({ runDirPath: spendLedgerState.runDirPath, spendLedger: ledgered.spendLedger }, (writeError, written) => {
			if (writeError) {
				finishWith(writeError);
				return;
			}
			spendLedgerLib.appendLifetimeSpendLedger({ lifetimeLedgerFilePath: spendLedgerState.lifetimeLedgerFilePath, spendLedger: ledgered.spendLedger }, (appendError) => {
				if (appendError) {
					finishWith(appendError);
					return;
				}
				xLog.status(`${spendLedgerLib.spendLedgerSummaryLineFor(ledgered.spendLedger)} -> ${written.ledgerFilePath}`);
				finishWith('');
			});
		});
	};
	const components = { ...defaultComponents, ...(deps.components || {}) };

	// ---- the orchestrator's own inputs, checked before a single component is constructed ----
	// These fire FIRST for a second reason as well as the doctrinal one: every component below is
	// now the real thing, and the real forger spends Voyage credit while the real replayManager
	// provisions Docker. A caller that has not said where its schema blocks are to be written has
	// not asked for a build, and must never get as far as either.
	if (!standardsDatabase || typeof standardsDatabase.saveBlock !== 'function') {
		callback(
			`graphBuilder build: a standardsDatabase is REQUIRED in deps and has no default. Every ` +
				`schema block is written THROUGH to the store as it is harvested, so a build with ` +
				`nowhere to write is a build that silently loses everything it made.`,
		);
		return;
	}
	if (isBlank(recipe && recipe.recipeName)) {
		callback(
			`graphBuilder build: the recipe has no recipeName. It names the manifest this build ` +
				`composes, and a manifest nobody can name is a manifest nobody can find again.`,
		);
		return;
	}
	if (isBlank(recipe.description)) {
		callback(
			`graphBuilder build: recipe '${recipe.recipeName}' has no description. The manifest ` +
				`REQUIRES one — a membership of sha256 addresses is unreadable, and the description ` +
				`is what tells the next person whether this is the graph they wanted. Add a ` +
				`"description" to the recipe.`,
		);
		return;
	}

	// ⟪spend ledger R1⟫ the pricing table and the lifetime ledger, resolved before anything can spend: an unpriceable build is
	// refused here, not after its first judgment
	const spendLedgerConfig = resolveSpendLedgerConfig(deps);
	if (spendLedgerConfig.error) {
		callback(spendLedgerConfig.error);
		return;
	}
	spendLedgerState.spendPricer = spendLedgerConfig.spendPricer;
	spendLedgerState.lifetimeLedgerFilePath = spendLedgerConfig.lifetimeLedgerFilePath;

	// vectorize is resolved BEFORE a single component is constructed: it decides whether the real
	// forger spends Voyage credit, and a caller who typed --vectorize=no must be refused here, not
	// after a container has been provisioned. deps.vectorize wins (the test seam and any future
	// programmatic caller); absent, --vectorize is read with a documented default of true.
	const vectorizeResolution = resolveVectorize(deps);
	if (vectorizeResolution.error) {
		callback(vectorizeResolution.error);
		return;
	}
	const vectorizeSpend = vectorizeResolution.value;

	// the vector cache, resolved once by the orchestrator (W-C-11) and threaded to every standard's forge: a path, or
	// the boolean false; a hermetic caller handing nothing gets the OPENED support store (single-file rule).
	const embeddingCacheFilePath = resolveEmbeddingCacheFilePath(deps, {
		supportStoreFilePath: standardsDatabase.databaseFilePath,
	});

	// rebridge scope is resolved alongside vectorize, same §6 discipline: a plain build MATERIALIZES frozen
	// decisions (no spend); --rebridge (scoped) RUNS the inference pre-pass. The documented default is NONE.
	const rebridgeResolution = resolveRebridge(deps);
	if (rebridgeResolution.error) {
		callback(rebridgeResolution.error);
		return;
	}
	const rebridgeScope = rebridgeResolution.value;
	// ⟪zeroBacklog B3⟫ a <source>:<hub> token must name a hub and a pairing this recipe has, before anything is provisioned
	const rebridgeScopeRefusal = rebridgeScopeRefusalFor({ rebridgeScope, bridgeList: Array.isArray(recipe.bridges) ? recipe.bridges : [], hubTokenList: (Array.isArray(recipe.hubs) ? recipe.hubs : []).map((oneHub) => oneHub.standard) });
	if (rebridgeScopeRefusal !== '') {
		callback(rebridgeScopeRefusal);
		return;
	}
	const confirmJudgedBaseChangeResolution = resolveConfirmJudgedBaseChange(deps);
	if (confirmJudgedBaseChangeResolution.error) {
		callback(confirmJudgedBaseChangeResolution.error);
		return;
	}
	const confirmedJudgedBaseBridgeNameList = confirmJudgedBaseChangeResolution.value;
	const confirmJudgedBaseChangeRefusal = confirmJudgedBaseChangeRefusalFor({ confirmedBridgeNameList: confirmedJudgedBaseBridgeNameList, bridgeList: Array.isArray(recipe.bridges) ? recipe.bridges : [] });
	if (confirmJudgedBaseChangeRefusal !== '') {
		callback(confirmJudgedBaseChangeRefusal);
		return;
	}
	// the inferred producer's run resources — injected by the orchestrator for a real reforge (P3b):
	// decisionStore is where a frozen decision block is read (plain build) / written (--rebridge);
	// inferenceConfig carries the real llmClient + topK/cosineFloor for a real --rebridge. Absent for an
	// authored-only build (the authored producer ignores both). A semantic bridge run WITHOUT a decisionStore
	// refuses BY NAME in the plugin — never a silent zero-edge success (§6).
	const decisionStore = deps.decisionStore || null;
	// ⟪P9, p9-judgmentPersistence 2026-07-31⟫ the judgment cache (decided = persisted; every
	// per-source LLM judgment lands on disk the moment it is decided) and the forensic match log
	// (one JSONL record per judgment, organized by pair). Opened by the orchestrator (actions.js,
	// which owns the documented defaults + the --judgmentCacheFilePath/--matchForensicsDirPath
	// overrides); null disables. The hermetic suites inject their own or omit them.
	const judgmentCache = deps.judgmentCache || null;
	const matchForensics = deps.matchForensics || null;
	// ⟪R-P2-1, 2026-08-03⟫ the R-1 fidelity-gate SEAM: injectable via deps.fidelityGateRunner,
	// with the REAL gate as the documented default — the production path is byte-unchanged (same
	// function, same refusals: missing ontology refuses, invention always fails). The hermetic
	// suites inject a SELF-ANNOUNCING stub that prints its own [fidelity] HERMETIC STUB line —
	// never a silent skip, which R-1's own doctrine forbids (a gate that quietly does not run is
	// indistinguishable from one that passed). This seam existed nowhere from R-1's in-build
	// landing (92aecda) until now, so every hermetic ceds-recipe build died at materialize on a
	// `docker inspect` of a double's fake container.
	const fidelityGateRunner = deps.fidelityGateRunner || runDeclaredFidelityGate;
	// ⟪campaign P2, W-A-11⟫ the real embeddingCoverage gate is the documented default; suites inject a stub
	const embeddingCoverageGateRunner = deps.embeddingCoverageGateRunner || embeddingCoverageGateLib.runEmbeddingCoverageGate;
	// ⟪campaign P2, W-C-21⟫ the real forgeCensus gate is the documented default
	const forgeCensusGateRunner = deps.forgeCensusGateRunner || forgeCensusGateLib.runForgeCensusGate;
	// ⟪RT-13.4 / R-WO-17⟫ the recipe's stage opt-in. roundTripStage is a legitimately-optional
	// boolean with a DOCUMENTED default of false during the big-bang retrofit (stated in -help;
	// doctrine §7.4 grants recipes the DEV choice) — and the default is never SILENT: the stage
	// runner prints the disposition line on every build. The guard lives here as well as in the
	// recipe schema because build() is reachable with a recipe object that never went through
	// validateRecipe (the test seam); a supplied-but-non-boolean value is refused by name, never
	// corrected.
	if (recipe.roundTripStage !== undefined && typeof recipe.roundTripStage !== 'boolean') {
		callback(
			`graphBuilder build: recipe '${recipe.recipeName}' has roundTripStage=` +
				`${JSON.stringify(recipe.roundTripStage)} — it must be a boolean when supplied ` +
				`(true runs the RT-13 round-trip stage post-materialization; false/absent does ` +
				`not). It was NOT corrected to a default.`,
		);
		return;
	}
	const roundTripStageEnabled = recipe.roundTripStage === true;
	const roundTripStageDisabledReason =
		recipe.roundTripStage === false
			? 'recipe says roundTripStage: false'
			: 'recipe default (roundTripStage absent)';
	// the stage runner SEAM (the R-P2-1 idiom): real runner by documented default; hermetic
	// suites inject a self-announcing stub so no test build writes into the canonical buildLogs
	// home. The roster is composed below, before phase A, so a declared-but-missing validator
	// refuses BEFORE any forge spend (R-WO-16: on every build, stage on or off).
	const roundTripStageRunner = deps.roundTripStageRunner || roundTripStageLib.runRoundTripStage;
	let roundTripValidatorRoster = null;
	// ⟪R-P2-2⟫ ONE vector-store resolver per build invocation (deps-injectable for tests; the
	// documented default is the real canonical-home resolver). Harvest injects the resolved
	// store per VECTORIZED standard; materialize hands the resolver to the restore path.
	// Hermetic builds never reach it: the harvest side asks only when the forge report declares
	// embeddingDims, and the restore side only consults it for ref-carrying nodes.
	// The support store path is taken from the OPENED standardsDatabase rather than re-resolved from
	// config here, and that is deliberate: it makes the frozen-vector store and the block store the
	// same file BY CONSTRUCTION. Two independent resolutions of "the configured path" are two things
	// that can disagree, and the failure would be silent — vectors written beside blocks that no
	// longer reference them.
	const vectorStoreResolver =
		deps.vectorStoreResolver ||
		makeVectorStoreResolver({ supportStoreFilePath: standardsDatabase.databaseFilePath });
	// inferenceConfig carries the reranker llmClient for a real --rebridge. The real-vs-stub SELECTION lives in
	// resolveInferenceConfig (the FACTORY seam): the suite injects a STUB via deps.inferenceConfig.llmClient; a
	// real --rebridge with no injected client MINTS the real one, which throws BY NAME when no key resolves.
	// ⟪skipAI⟫ WHICH judge answers, resolved before the config that carries it. A refusal here must
	// reach the operator before any judging begins, exactly as a keyless --rebridge does.
	const reuseResolution = resolveReuseForgedBlocks(deps, deps.commandLineParameters);
	if (reuseResolution.error) {
		callback(reuseResolution.error);
		return;
	}
	const reuseForgedBlocks = reuseResolution.value;

	const sourceWindowResolution = resolveSourceWindow(deps, deps.commandLineParameters);
	if (sourceWindowResolution.error) {
		callback(sourceWindowResolution.error);
		return;
	}
	const sourceWindow = sourceWindowResolution.value;

	const debugJudgeResolution = resolveDebugJudge(deps, deps.commandLineParameters);
	if (debugJudgeResolution.error) {
		callback(debugJudgeResolution.error);
		return;
	}
	const debugJudgeRule = debugJudgeResolution.value;
	// ⟪F-4, Build 3⟫ --approveStaleHitReask: resolved and checked against the recipe, the rebridge scope and the debug judge here;
	// recorded in the build log; handed to the framework in inferenceConfig (its stale-hit pre-pass is what uses it)
	const approveStaleHitReaskResolution = resolveApproveStaleHitReask(deps);
	if (approveStaleHitReaskResolution.error) {
		callback(approveStaleHitReaskResolution.error);
		return;
	}
	const staleHitReaskApprovalCountByBridgeName = approveStaleHitReaskResolution.value;
	const approveStaleHitReaskRefusal = approveStaleHitReaskRefusalFor({ approvalCountByBridgeName: staleHitReaskApprovalCountByBridgeName, bridgeList: Array.isArray(recipe.bridges) ? recipe.bridges : [], rebridgeScope, debugJudgeRule });
	if (approveStaleHitReaskRefusal !== '') {
		callback(approveStaleHitReaskRefusal);
		return;
	}
	Object.keys(staleHitReaskApprovalCountByBridgeName).forEach((bridgeName) => {
		xLog.status(`graphBuilder build: [staleHit] APPROVED by OS user '${os.userInfo().username}': re-ask of exactly ${staleHitReaskApprovalCountByBridgeName[bridgeName]} stale cache hit(s) of bridge ${bridgeName} (--approveStaleHitReask=${bridgeName}:${staleHitReaskApprovalCountByBridgeName[bridgeName]}); paid calls, refused unless the count found is exactly this`);
	});
	if (debugJudgeRule) {
		xLog.status(
			`graphBuilder build: --useDebugJudge='${debugJudgeRule}' — THE REAL RERANKER IS NOT BEING USED. ` +
				`Judgments this run are mechanical and every resulting node and edge is flagged ` +
				`${judgeProviderRegistryLib.DEBUG_JUDGE_MARK}. No Opus credit will be spent on inference.`,
		);
	}

	// ⟪JOB 4, 2026-09-07⟫ JUDGE CONSTRUCTION IS A taskList STEP, and the reason is docket (vi): the Ollama
	// provider's identity carries a model digest that can only be read over HTTP, so provider construction is
	// callback-shaped for every row. What was a synchronous { value }/{ error } resolution is now one step
	// whose completion the rest of the build waits on — the framework is handed a CONSTRUCTED, VALIDATED,
	// FROZEN provider and never a promise of one.
	//
	// IT SITS EXACTLY WHERE THE SYNCHRONOUS RESOLUTION SAT, and that placement is deliberate rather than
	// incidental. The orchestrator's own cheap refusals (no standardsDatabase, no recipeName, no description)
	// still fire FIRST, as that block's own comment insists they must, so a caller who has not said where to
	// write is still refused before anything is constructed. Moving construction earlier would have made a
	// keyless judge the reported fault for a build whose recipe was the real problem.
	const judgeConstructionTaskList = new taskListPlus();
	judgeConstructionTaskList.push((args, next) => {
		resolveInferenceConfig(deps, rebridgeScope, debugJudgeRule, (inferenceConfigError, resolvedInferenceConfig) => {
			if (inferenceConfigError) {
				next(inferenceConfigError);
				return;
			}
			const metered = spendMeteredInferenceConfigFor({ inferenceConfig: resolvedInferenceConfig, spendPricer: spendLedgerState.spendPricer });
			if (metered.error) {
				next(metered.error);
				return;
			}
			// ⟪F-4, Build 3⟫ the approval rides in inferenceConfig only when one was given, so an ordinary run's config is what it was
			next('', { ...args, inferenceConfig: Object.keys(staleHitReaskApprovalCountByBridgeName).length === 0 ? metered.inferenceConfig : { ...metered.inferenceConfig, staleHitReaskApprovalCountByBridgeName } });
		});
	});
	pipeRunner(judgeConstructionTaskList.getList(), {}, (judgeConstructionError, judgeConstructionResult) => {
		if (judgeConstructionError) {
			callback(judgeConstructionError);
			return;
		}
		const inferenceConfig = judgeConstructionResult.inferenceConfig;

		const forger = components.forger();
		const replay = components.replayManager();
		const bridgeMaker = components.bridgeMaker();
		const manifest = components.manifestEditor({ standardsDatabase }).init({
			name: recipe.recipeName,
			description: recipe.description,
			recipe,
			// provenance for the manifest: the recipe's own content hash (verifies "built from exactly
			// this recipe text") and the recipe file's name. Both come from the build entry (actions.js
			// read the file); a caller that has neither records nothing rather than inventing precision.
			recipeText: deps.recipeText,
			recipeFileName: deps.recipePath ? path.basename(deps.recipePath) : '',
			// ⟪campaign P2, W-C-8⟫ the parent manifest the operator named (-build --basedOnManifestRefId); absent = none named
			...(deps.basedOnManifestRefId !== undefined ? { basedOnManifestRefId: deps.basedOnManifestRefId } : {}),
		});

		const standards = Array.isArray(recipe.standards) ? recipe.standards : [];
		const hubs = Array.isArray(recipe.hubs) ? recipe.hubs : [];
		const bridges = Array.isArray(recipe.bridges) ? recipe.bridges : [];
		const hubStdSet = new Set(hubs.map((h) => String(h.standard).toLowerCase()));
		// ⟪lane DES⟫ the layers the recipe activates, and per standard token the keys the forger is asked to produce
		const recipeLayerList = Array.isArray(recipe.layers) ? recipe.layers : [];
		const layerKeyListByToken = recipeLayerList.reduce((soFar, oneLayer) => {
			const token = String(oneLayer.standard).toLowerCase();
			return { ...soFar, [token]: (soFar[token] || []).concat([oneLayer.layer]) };
		}, {});

		// ---- the build's report directory (hubReimplementation Phase 2, SPEC §5) ----
		// ONE directory per build invocation under the canonical dataStores home (the actions.js
		// documented-default precedent), named recipe + wall-clock start, created lazily by the
		// first standard that has something to write. The hub prose-divergence and skip reports
		// land here — the build orchestrator owns the build's log directory; the forger carries
		// report DATA only and writes nothing.
		const buildStartedAt = new Date();
		const buildRunStamp = buildStartedAt
			.toISOString()
			.replace(/[-:]/g, '')
			.replace(/\..+$/, '')
			.replace('T', '-');
		const buildLogsDirPathResolution = resolveBuildLogsDirPath(deps);
		if (buildLogsDirPathResolution.error) {
			callback(buildLogsDirPathResolution.error);
			return;
		}
		const buildReportsDirPath = path.join(
			buildLogsDirPathResolution.value,
			`${recipe.recipeName}_${buildRunStamp}`,
		);
		// ⟪spend ledger R1⟫ from here every exit writes the spend ledger into this directory
		spendLedgerState.runDirPath = buildReportsDirPath;
		spendLedgerState.buildRunStamp = buildRunStamp;
		spendLedgerState.buildStartedAtIso = buildStartedAt.toISOString();

		// PHASE A -> PHASE C carry (P2, implementationPlan_bridge_072426 §7). A bridge's relationship block
		// name is version-keyed on BOTH endpoints with the REAL resolved versions the forge READ (the a4a0da2
		// rule) — NOT the recipe token — so Phase A records, per standard TOKEN, the resolved version the forger
		// reported and the harvested base schema block (the bridge restores its dependency bases from these into
		// the dependency graph so the producer can WALK them).
		const resolvedVersionByToken = {};
		// ⟪campaign P2, W-C-21⟫ one entry per forged standard: { standardName, nodeCountByRole, edgeCountByType }
		const forgeCensusExpectationList = [];
		const baseBlockByToken = {};
		// ⟪campaign P3, W-C-7⟫ the stored refId of each standard's base block, from the add report (forged) or the store row
		// (reused) — what a relationship block names in blocks.requires
		const baseBlockRefIdByToken = {};
		// The build's ONE embedding identity (all standards in a run share the run's embedder), captured
		// in Phase A and reused for the Phase C relationship-block harvest header: a bridged node is an
		// embedded base node, so its relationship block must declare the SAME embeddingDims/model as the
		// bases or the materialize restore gate refuses it. Undefined on --vectorize=false, when the
		// optional header fields drop and no block carries a vector.
		let buildEmbeddingModelVersion;
		let buildEmbeddingDims;

		// ---- Phase A: forge each standardBase (+ hub block when the standard is a hub) ----
		// The forge runs BEFORE the graph is provisioned (targetArchitectureDesign §4.4). A forge
		// bundle never sees, needs or wants a graph, so provisioning one first would spend a container
		// on material that may not exist — and a standard with no forge bundle now fails before any
		// docker command is attempted.
		// ⟪ITEM 4, 2026-08-11⟫ attemptBaseBlockReuse — RETRIEVE an already-forged standardBase instead of
		// forging it. Answers callback('', true) when it reused, ('', false) on a clean miss (the caller
		// forges), or (error) on a fault.
		//
		// HOW THE NAME IS KNOWN WITHOUT FORGING. The recipe usually says version 'current', and phase A
		// normally composes the subject AFTER the forge from its snapshot-provenance triple. forger
		// .getVersionStamp answers that triple from the descriptor's PINNED snapshot and its provenance
		// file — the SAME deriveVersionStamp arithmetic the forge uses — and REFUSES BY NAME when the
		// answer would need a parse. The subject is then composed HERE with the very same functions phase
		// A uses (explicitVersionFrom, slugifyVersion, suffixMarkerForKind), so the reused name and the
		// forged name cannot drift.
		//
		// WHAT REUSE MUST STILL SUPPLY, because phase C reads all of it: the block itself
		// (baseBlockByToken), the resolved version (resolvedVersionByToken, which keys phase C's
		// relationship subjects), and the run's EMBEDDING IDENTITY — recovered from the stored block's own
		// header line, since phase C's relationship harvest must declare the same embeddingDims/model as
		// the bases or the materialize restore gate refuses it.
		//
		// A MISS IS A STATE, NOT AN ERROR. Nothing stored means forge normally.
		const attemptBaseBlockReuse = (std, callback) => {
			if (!reuseForgedBlocks) {
				callback('', false);
				return;
			}
			const stamp = components.forger.getVersionStamp({ standard: std.token });
			if (stamp.error) {
				xLog.status(`  [A] ${std.token}: cannot name a stored block without forging — ${stamp.error}`);
				callback('', false);
				return;
			}
			const reuseVersion = explicitVersionFrom(stamp.value);
			const composedReuseSubject = vocabulary.baseSubject({ standardKey: std.token, version: reuseVersion });
			if (composedReuseSubject.error) {
				callback(composedReuseSubject.error);
				return;
			}
			const reuseSubject = composedReuseSubject.subject;
			standardsDatabase.findBlockBySubject(
				{ kind: 'standardBase', subject: reuseSubject, version: reuseVersion },
				(findError, found) => {
					if (findError) {
						callback(findError);
						return;
					}
					if (!found) {
						xLog.status(`  [A] ${std.token}: no stored block for '${reuseSubject}' — forging`);
						callback('', false);
						return;
					}
					// getBlock returns the whole ROW and VERIFIES the content address before handing it back,
					// so reuse inherits corruption detection for free: a tampered or truncated block is
					// refused by name here rather than materializing into a graph.
					standardsDatabase.getBlock({ refId: found.refId }, (getError, blockRow) => {
						if (getError) {
							callback(`reuse ${reuseSubject}: ${getError}`);
							return;
						}
						if (!blockRow || blockRow.text === undefined || blockRow.text === null) {
							callback(
								`reuse ${reuseSubject}: the store found block ${found.refId} by subject but ` +
									`returned no text for it.`,
							);
							return;
						}
						const text = typeof blockRow.text === 'string' ? blockRow.text : `${blockRow.text}`;
						// the block's FIRST LINE is its header; the embedding identity is declared there.
						let header = {};
						const parseHeader = () => {
							header = JSON.parse(text.slice(0, text.indexOf('\n')));
						};
						try {
							parseHeader();
						} catch (headerError) {
							callback(
								`reuse ${reuseSubject}: the stored block's header line is not parseable JSON ` +
									`(${headerError.message}) — refusing to reuse a block whose embedding identity ` +
									`cannot be read.`,
							);
							return;
						}
						// I7b — the reuse path's ONLY inspection of the text used to be the header line
						// above. Ask, now, whether the block it matched by NAME actually carries the hub
						// this recipe declared. Refused BY NAME; nothing substituted. (Phase 2a.)
						const hublessReuseRefusal = refuseHublessReuseUnderDeriveHub({
							deriveHub: hubStdSet.has(String(std.token).toLowerCase()),
							reusedBlockText: text,
							subject: reuseSubject,
						});
						if (hublessReuseRefusal !== '') {
							callback(hublessReuseRefusal);
							return;
						}
						resolvedVersionByToken[std.token] = reuseVersion;
						baseBlockByToken[std.token] = { blockText: text, refId: found.refId };
						buildEmbeddingModelVersion = header.embeddingModelVersion;
						buildEmbeddingDims = header.embeddingDims;
						xLog.status(
							`  [A] REUSED ${reuseSubject} -> standardBase ${found.refId} (forged ${found.createdAt}) ` +
								`— NOT FORGED. --reuseForgedBlocks resolves by NAME, so this is only correct if the ` +
								`forge that made it is the forge you mean.`,
						);
						manifest.add(
							{
								subject: reuseSubject,
								kind: 'standardBase',
								version: reuseVersion,
								description: `standardBase schema block for ${reuseSubject}, REUSED (not forged) by recipe '${recipe.recipeName}'`,
								// refId MUST ride along: manifestEditor re-derives the content address from the
								// text and refuses a block claiming an address that does not describe it. A
								// reused block already HAS its address — omitting it claimed '' and was rightly
								// refused.
								schemaBlock: { blockText: text, refId: found.refId },
							},
							(addError) => {
								if (!addError) {
									baseBlockRefIdByToken[std.token] = found.refId;
								}
								callback(addError ? `reuse add ${reuseSubject}: ${addError}` : '', !addError);
							},
						);
					});
				},
			);
		};

		const forgeOneStandard = (std, done) => {
			attemptBaseBlockReuse(std, (reuseError, reused) => {
				if (reuseError) {
					done(reuseError);
					return;
				}
				if (reused) {
					// ⟪lane DES⟫ a layer is produced over the base as the forger SHAPES it and minted in the graph that holds it;
					// a reused base was never shaped in this build, so its layers cannot be made here. Refused by name rather
					// than built without the layers the recipe asked for.
					if ((layerKeyListByToken[String(std.token).toLowerCase()] || []).length) {
						done(`[A] ${std.token}: its base block was REUSED from the store, and the recipe names layer(s) ${layerKeyListByToken[String(std.token).toLowerCase()].join(', ')} of it; layers are produced over a base forged in the same build. Build with a fresh store (or without reuse) to make them.`);
						return;
					}
					done('');
					return;
				}
				forgeOneStandardByForging(std, done);
			});
		};

		const forgeOneStandardByForging = (std, done) => {
			// The base block's subject and version are the RESOLVED EXPLICIT version, never the recipe's
			// floating 'current' — so they are composed AFTER the forge, from its snapshot-provenance triple
			// (in the forge task below). explicitVersion is the pretty resolved version (blocks.version and
			// the harvest header); baseSubject SLUGS it for a clean key and appends the '_base' marker DERIVED
			// from the kind, so the name and the kind cannot drift (the store's suffix<->kind gate refuses
			// them if they do). Both are filled before the harvest/add tasks that read them run.
			let explicitVersion = '';
			let baseSubject = '';
			const taskList = new taskListPlus();

			// DISPOSE-ON-FAILURE (Item 4). The scratch graph is created mid-pipeline; every step after it
			// (init, harvest, add) can fail, and pipeRunner aborts the list before its trailing delete
			// task runs — stranding a live DEV_* container. createdGraph/deleteAttempted let the final
			// handler best-effort dispose exactly what was created, exactly once: the success path's own
			// delete task runs (deleteAttempted), so the handler does not double-delete; a mid-pipeline
			// failure did NOT reach that task, so the handler disposes.
			let createdGraph = null;
			let deleteAttempted = false;

			taskList.push((args, next) => {
				// vectorize is STATED, not omitted. The forger has no default for it (Phase 4, work
				// group 4) precisely because this call used to leave it out and get real embeddings and
				// a real bill by silence. -build's contract, in graphBuilder's own -help, is that it
				// "spends embedding credit BY DEFAULT"; that promise is made HERE, in one greppable
				// place, rather than by an absent field agreeing with an in-code true.
				//
				// FIXED (Item 11): the graphBuilder operator CAN now turn this off. `vectorize` is
				// resolved once at the top of build() from --vectorize (documented default true) or an
				// explicit deps.vectorize, and threaded here — so a rehearsal build (`--vectorize=false`)
				// spends nothing, and a typed `--vectorize=no` is refused rather than silently ignored.
				// deriveHub is the HUB-FOLD SIGNAL (§7, new design): when this standard is named in
				// recipe.hubs, the forger derives its hub and folds it into the nodeEdges it returns, so
				// the ordinary [StandardBase] init+harvest below mints ONE block carrying base + hub. A
				// non-hub standard passes false and gets base-only nodeEdges.
				forger.forge(
					{
						standard: std.token,
						version: std.version,
						vectorize: vectorizeSpend,
						embeddingCacheFilePath,
						deriveHub: hubStdSet.has(String(std.token).toLowerCase()),
						layerKeyList: layerKeyListByToken[String(std.token).toLowerCase()] || [],
					},
					(err, forgeReport) => {
						// ⟪spend ledger R1⟫ what this forge's embedder spent. A FAILED forge hands it up beside its error when it got far
						// enough to embed (the forger's own contract); a SUCCESSFUL one must carry the list (COMPONENT_SHAPES forger
						// resultKeys), and a report without it is refused by name rather than counted as having spent nothing.
						if (err) {
							if (forgeReport && Array.isArray(forgeReport.embeddingSpendRecordList)) {
								spendLedgerState.embeddingSpendRecordList.push(...forgeReport.embeddingSpendRecordList);
							}
						} else if (!forgeReport || !Array.isArray(forgeReport.embeddingSpendRecordList)) {
							next(`forge ${std.token}: the forge report carries no embeddingSpendRecordList (${JSON.stringify(forgeReport && forgeReport.embeddingSpendRecordList)}); every forge states what its embedder spent, [] when it embedded nothing`);
							return;
						} else {
							spendLedgerState.embeddingSpendRecordList.push(...forgeReport.embeddingSpendRecordList);
						}
						if (!err) {
							// The EXPLICIT resolved version replaces the recipe's floating 'current' in every
							// persisted place: composed HERE from the forge's snapshot-provenance triple, then
							// read by the harvest header (pretty), the block subject (slugged), and blocks.version.
							explicitVersion = explicitVersionFrom(forgeReport);
							const composedBaseSubject = vocabulary.baseSubject({ standardKey: std.token, version: explicitVersion });
							if (composedBaseSubject.error) {
								next(`[A] ${std.token}: ${composedBaseSubject.error}`);
								return;
							}
							baseSubject = composedBaseSubject.subject;
							// carried per token for Phase C's version-keyed relationship subjects — NOT the
							// recipe token, NOT bundleVersion.
							resolvedVersionByToken[std.token] = explicitVersion;
							// ⟪campaign P2, W-C-21⟫ the kit's counts for this standard, compared with the graph at materialize
							// ⟪lane DES⟫ a layer's nodes carry its standard's _source, so its counts join the standard's expectation: the
							// census then proves every layer node and edge reached the graph, by role and by type
							const layerStatsList = forgeReport.layerReportList.map((oneLayer) => oneLayer.layerStats);
							const mergedCountOf = (countByName, fieldName) => layerStatsList.reduce((soFar, oneStats) => Object.keys(oneStats[fieldName]).reduce((merged, oneName) => ({ ...merged, [oneName]: (merged[oneName] || 0) + oneStats[fieldName][oneName] }), soFar), { ...(countByName || {}) });
							forgeCensusExpectationList.push({ standardName: forgeReport.standard, nodeCountByRole: (forgeReport.forgeStats || {}).nodeCountByRole && mergedCountOf(forgeReport.forgeStats.nodeCountByRole, 'nodeCountByRole'), edgeCountByType: (forgeReport.forgeStats || {}).edgeCountByType && mergedCountOf(forgeReport.forgeStats.edgeCountByType, 'edgeCountByType') });
								// same embedder for every standard in the run — captured for Phase C's
								// relationship harvest header (undefined on --vectorize=false).
								buildEmbeddingModelVersion = forgeReport.embeddingModelVersion;
								buildEmbeddingDims = forgeReport.nodeEdges.embeddingDims;
						}
						next(err ? `forge ${std.token}: ${err}` : '', { ...args, forgeReport });
					},
				);
			});

			// ---- hub-fold reports (hubReimplementation Phase 2, SPEC §5) ----
			// Present on the forge report ONLY when this standard's forge folded a hub. An EMPTY
			// report is written explicitly (SPEC §5: "no report" must always mean "did not run").
			taskList.push((args, next) => {
				if (
					args.forgeReport.hubDivergenceReport === undefined &&
					args.forgeReport.hubSkipReport === undefined
				) {
					next('', args);
					return;
				}
				// ⟪P2-review S-1⟫ the two reports are a PAIR from one fold; one without the other is
				// a malformed forge report, refused BY NAME — not a JSON.stringify(undefined) crash
				// inside the write callback.
				if (
					args.forgeReport.hubDivergenceReport === undefined ||
					args.forgeReport.hubSkipReport === undefined
				) {
					next(
						`build: the forge report for ${std.token} carries ` +
							`${args.forgeReport.hubDivergenceReport === undefined ? 'NO hubDivergenceReport' : 'NO hubSkipReport'} ` +
							`while its pair is present — the fold emits both together (explicit-empty when ` +
							`empty), so half a pair is a malformed report, refused rather than half-written.`,
					);
					return;
				}
				fs.mkdir(buildReportsDirPath, { recursive: true }, (mkdirError) => {
					if (mkdirError) {
						next(
							`build: cannot create the build report directory ` +
								`'${buildReportsDirPath}': ${mkdirError.message}`,
						);
						return;
					}
					// ⟪R5 S5, 2026-10-21⟫ named for the HUB whose fold produced them, so a two-hub build writes one pair per hub
					// and no hub's reports carry another hub's name (no reader of the old names exists, measured: R5 DEVLOG)
					const hubToken = String(std.token).toLowerCase();
					const divergenceReportPath = path.join(buildReportsDirPath, `proseDivergence.${hubToken}.json`);
					const skipReportPath = path.join(buildReportsDirPath, `hubSkipReport.${hubToken}.json`);
					fs.writeFile(
						divergenceReportPath,
						JSON.stringify(args.forgeReport.hubDivergenceReport, null, '\t'),
						(divergenceWriteError) => {
							if (divergenceWriteError) {
								next(
									`build: cannot write '${divergenceReportPath}': ` +
										`${divergenceWriteError.message}`,
								);
								return;
							}
							fs.writeFile(
								skipReportPath,
								JSON.stringify(args.forgeReport.hubSkipReport, null, '\t'),
								(skipWriteError) => {
									if (skipWriteError) {
										next(
											`build: cannot write '${skipReportPath}': ${skipWriteError.message}`,
										);
										return;
									}
									xLog.status(
										`  [hubReports] ${args.forgeReport.hubDivergenceReport.length} ` +
											`prose-divergence row(s) -> ${divergenceReportPath}; ` +
											`${args.forgeReport.hubSkipReport.length} skip row(s) -> ${skipReportPath}`,
									);
									next('', args);
								},
							);
						},
					);
				});
			});

			// ⟪P2-review S-2⟫ the heap gate fires BEFORE any container is provisioned, so an
			// under-provisioned process refuses by name (with the --max-old-space-size remedy)
			// instead of OOM-killing mid-load and stranding the scratch graph.
			taskList.push((args, next) => {
				const adequacy = resolveHeapAdequacy({
					nodeCount: args.forgeReport.nodeEdges.nodes.length,
					embeddingDims: args.forgeReport.nodeEdges.embeddingDims,
				});
				if (adequacy.error) {
					next(adequacy.error);
					return;
				}
				next('', args);
			});

			taskList.push((args, next) => {
				replay.create({ purpose: 'forge' }, (err, workingGraph) => {
					if (!err) {
						createdGraph = workingGraph;
					}
					next(err ? `create(forge) for ${std.token}: ${err}` : '', { ...args, workingGraph });
				});
			});

			// the forger produced; replayManager loads. The label the harvest will select on is the
			// label init stamps — handed down, not hoped for. When this standard is a hub, forgeReport
			// .nodeEdges ALREADY carries the folded hub (the forger concatenated it); applyLabels ADDS
			// StandardBase to every loaded node WITHOUT removing its own labels (replayManager
			// withAppliedLabels is a union), so the hub nodes gain StandardBase alongside their intrinsic
			// HubReference/HubDefinition and harvest with the base as one block.
			taskList.push((args, next) => {
				replay.init(
					{
						inGraph: args.workingGraph,
						nodeEdges: args.forgeReport.nodeEdges,
						applyLabels: [BASE_GRAPH_LABEL],
						sourceLabel: `nodeEdges from forge bundle '${std.token}'`,
					},
					// CAPTURE THE LOADED CONSERVATION SUMMARY. It is computed at LOAD time from the payload
					// in hand and threaded to the harvest below, because the scratch graph is destroyed
					// immediately after harvest and the loaded side cannot be recovered afterwards.
					(err, initReport) =>
						next(err ? `init ${std.token}: ${err}` : '', {
							...args,
							loadedConservationSummary: initReport && initReport.loadedConservationSummary,
						}),
				);
			});

			// ⟪R-P2-2⟫ resolve this standard's vector-store BEFORE the harvest, exactly when the block
			// will carry vectors (the forge report's embeddingDims is the declaration). An un-vectorized
			// build resolves nothing and creates no store file — hermetic runs never touch the canonical
			// home. With the store injected, the harvested block carries per-node embeddingRefs and the
			// raw vectors land in the sidecar, so the block text stays under the V8 string ceiling
			// whatever the card population.
			taskList.push((args, next) => {
				if (
					args.forgeReport.nodeEdges.embeddingDims === null ||
					args.forgeReport.nodeEdges.embeddingDims === undefined
				) {
					next('', { ...args, standardVectorStore: undefined });
					return;
				}
				vectorStoreResolver(std.token, (resolveError, standardVectorStore) => {
					if (resolveError) {
						next(`harvest standardBase ${std.token}: ${resolveError}`);
						return;
					}
					next('', { ...args, standardVectorStore });
				});
			});

			taskList.push((args, next) => {
				replay.harvest(
					{
						inGraph: args.workingGraph,
						selectionLabels: [BASE_GRAPH_LABEL],
						vectorStore: args.standardVectorStore,
						// ⟪JOB 2⟫ the forge-to-harvest conservation gate. This block WAS loaded through init,
						// so it gets a real comparison rather than the declared exemption.
						conservationExpectation: args.loadedConservationSummary,
						header: {
							blockType: 'standardBase',
							standardKey: std.token,
							version: explicitVersion,
							// EMBEDDING/ADDRESSING HEADER (restored 2026-07-26). A standardBase block that
							// CARRIES vectors must declare, in its header, the property naming its stable URI
							// and the width + model the vectors were made at: the block serializer copies these
							// from the header (replay-block.serializeHeaderLine) and the restore gate REFUSES an
							// embedded block whose header omits embeddingDims. From the 2026-07-23 stub->real
							// rewrite (1b091d1) this header was a bare {blockType,standardKey,version}, so EVERY
							// embedded build failed on restore while un-embedded builds (which need none of
							// this) passed — a whole path no credit-free suite could see. Values are CARRIED
							// from the forge report, never invented; on --vectorize=false the forger reports
							// them undefined/null and the optional fields drop, as an un-embedded block wants.
							stableUriPropertyName: args.forgeReport.stableUriPropertyName,
							resolutionKey: args.forgeReport.stableUriPropertyName,
							// ⟪campaign P3, W-C-12⟫ the vector-id grammar this block's embeddingRefs were minted under (2: model + dims
							// + text), named so a reader can tell a v1 ref from a v2 ref by name instead of by failure. Present only
							// when the block carries vectors (an un-embedded block mints no ref).
							embeddingRefGrammar: args.forgeReport.embeddingModelVersion ? require('../../../lib/content-address/content-address')().VECTOR_ID_GRAMMAR_VERSION : undefined,
							embeddingModelVersion: args.forgeReport.embeddingModelVersion,
							embeddingEncoding: 'base64',
							embeddingDtype: 'float32',
							embeddingByteOrder: 'little-endian',
							embeddingDims: args.forgeReport.nodeEdges.embeddingDims,
						},
					},
					(err, schemaBlock) => {
						if (!err) {
							// the harvested base block — kept per token so a bridge can RESTORE its dependency
							// bases into the dependency graph (Phase C), the source the producer WALKs.
							baseBlockByToken[std.token] = schemaBlock;
							// ⟪JOB 6a⟫ the conservation verdict for this block, written where the promotion gate reads it.
							const artifactRefusal = writeConservationArtifact({ buildReportsDirPath, schemaBlock });
							if (artifactRefusal) {
								next(`harvest standardBase ${std.token}: ${artifactRefusal}`);
								return;
							}
						}
						next(err ? `harvest standardBase ${std.token}: ${err}` : '', { ...args, schemaBlock });
					},
				);
			});

			// add takes the harvested SCHEMA BLOCK, not an id: manifestEditor owns storing, and it
			// re-derives the content address from the text before writing, so a block cannot enter the
			// store under an address that does not describe it.
			taskList.push((args, next) => {
				manifest.add(
					{
						subject: baseSubject,
						kind: 'standardBase',
						version: explicitVersion,
						description: `standardBase schema block for ${baseSubject}, forged by recipe '${recipe.recipeName}'`,
						schemaBlock: args.schemaBlock,
					},
					(err, addReport) => {
						if (err) {
							next(`add standardBase ${baseSubject}: ${err}`);
							return;
						}
						// alreadyPresent is REPORTED, not inferred. standards-database.saveBlock content-addresses
						// the block and answers { refId, alreadyPresent } — true meaning 'the same bytes ARE the same
						// block. Not an error, not a rewrite.' It is emitted here because A BYTE-IDENTITY GATE CANNOT
						// READ IT FROM THE ABSENCE OF A NEW ROW: a forge that silently skipped writing also inserts
						// nothing, and by row count the two are indistinguishable. Observability ONLY — this line
						// changes no block text, no block id and no control flow. (versionFromStamp order, scope
						// addition authorized by the design authority 2026-08-31.)
						baseBlockRefIdByToken[std.token] = addReport.schemaBlockRefId;
						xLog.status(
							`  [A] forge ${baseSubject} -> standardBase ${addReport.schemaBlockRefId} ` +
								`(alreadyPresent ${addReport.alreadyPresent === true ? 'true' : addReport.alreadyPresent === false ? 'false' : 'NOT REPORTED'})`,
						);
						next('', args);
					},
				);
			});

			// ⟪lane DES, cedsRichness-101226, 2026-10-12; COPPER_RIVER ruling Q1⟫ PHASE A2 — THE LAYERS of this standard, each its
			// OWN block (kind 'layer'), minted in the SAME working graph, which still holds the base the layer's edges land on.
			// Per layer: init its nodeEdges under the StandardLayer label; harvest its nodes by [StandardLayer, <layerLabel>]
			// and its edges by the types it declared, taking an edge when EITHER endpoint is a layer node (edgeEndpointRule
			// 'eitherSelected': a layer's edges reach base nodes it requires and does not copy); add it requiring the base.
			taskList.push((args, next) => {
				const layerReportList = args.forgeReport.layerReportList;
				eachSeries(
					layerReportList,
					(oneLayer, layerDone) => {
						const composedLayerSubject = vocabulary.layerSubject({ standardKey: std.token, version: explicitVersion, layerKey: oneLayer.layerKey, layerVersion: oneLayer.layerVersion });
						if (composedLayerSubject.error) {
							layerDone(`[A2] ${std.token}: ${composedLayerSubject.error}`);
							return;
						}
						replay.init(
							{ inGraph: args.workingGraph, nodeEdges: oneLayer.nodeEdges, applyLabels: [vocabulary.STANDARD_LAYER_LABEL], sourceLabel: `nodeEdges of layer '${oneLayer.layerKey}' of '${std.token}'` },
							(initError, initReport) => {
								if (initError) {
									layerDone(`init layer ${composedLayerSubject.subject}: ${initError}`);
									return;
								}
								replay.harvest(
									{
										inGraph: args.workingGraph,
										selectionLabels: [vocabulary.STANDARD_LAYER_LABEL, oneLayer.layerLabel],
										edgeTypeList: oneLayer.harvestEdgeTypeList,
										edgeEndpointRule: 'eitherSelected',
										conservationExpectation: initReport && initReport.loadedConservationSummary,
										header: {
											blockType: vocabulary.SCHEMA_BLOCK_KIND.LAYER,
											standardKey: std.token,
											version: explicitVersion,
											layerKey: oneLayer.layerKey,
											layerVersion: oneLayer.layerVersion,
											stableUriPropertyName: 'uri',
											resolutionKey: 'uri',
										},
									},
									(harvestError, layerSchemaBlock) => {
										if (harvestError) {
											layerDone(`harvest layer ${composedLayerSubject.subject}: ${harvestError}`);
											return;
										}
										const layerArtifactRefusal = writeConservationArtifact({ buildReportsDirPath, schemaBlock: layerSchemaBlock });
										if (layerArtifactRefusal) {
											layerDone(`harvest layer ${composedLayerSubject.subject}: ${layerArtifactRefusal}`);
											return;
										}
										manifest.add(
											{
												subject: composedLayerSubject.subject,
												kind: vocabulary.SCHEMA_BLOCK_KIND.LAYER,
												version: explicitVersion,
												requires: [baseBlockRefIdByToken[std.token]],
												description: `layer schema block for ${composedLayerSubject.subject} (layer '${oneLayer.layerKey}' version ${oneLayer.layerVersion} of ${std.token}), forged by recipe '${recipe.recipeName}'`,
												schemaBlock: layerSchemaBlock,
											},
											(addError, addReport) => {
												if (addError) {
													layerDone(`add layer ${composedLayerSubject.subject}: ${addError}`);
													return;
												}
												xLog.status(`  [A2] layer ${composedLayerSubject.subject} -> layer ${addReport.schemaBlockRefId} (alreadyPresent ${addReport.alreadyPresent === true ? 'true' : addReport.alreadyPresent === false ? 'false' : 'NOT REPORTED'})`);
												layerDone('');
											},
										);
									},
								);
							},
						);
					},
					(layerError) => next(layerError || '', args),
				);
			});

			// NO SEPARATE HUB BLOCK (hub-fold design 2026-07-24). A hub standard's hub is already folded
			// into the base nodeEdges by the forger and harvested with the base above — one block per
			// standard. The first Phase-3 attempt's second block (deserialize base -> forgeHub -> init ->
			// harvest(:HubReference:HubDefinition) -> add({..._hub})) is deleted: the replay engine's
			// conjunctive labelMatch could not union two hub node types and fetchEdgesWithinLabels dropped
			// the hub's cross-boundary HAS_<HUB>_* edges. Folding into the base dissolves both — the edges
			// live within one [StandardBase] block, both endpoints present. The '_hub' subject marker
			// and kind:'hub' stay RESERVED in vocabulary, harmless and unused.

			taskList.push((args, next) => {
				deleteAttempted = true;
				replay.delete(args.workingGraph, (err) => next(err || '', args));
			});

			pipeRunner(taskList.getList(), {}, (err) => {
				if (err && createdGraph && !deleteAttempted) {
					// a mid-pipeline failure stranded the forge graph — best-effort dispose it, then report
					// the ORIGINAL error (with a note if disposal also failed). The build's failure is the
					// forge failure; a disposal that also fails must not mask it.
					replay.delete(createdGraph, (deleteErr) => {
						done(
							deleteErr
								? `${err} (its scratch graph '${createdGraph.graphName}' also failed to dispose and is leaking: ${deleteErr})`
								: err,
						);
					});
					return;
				}
				done(err || '');
			});
		};

		const phaseA = (done) => eachSeries(standards, forgeOneStandard, done);

		// ---- Phase C: bridges (materialize dep graph, run bridge, harvest labeled relationships) ----
		// ⟪campaign P2, W-A-3⟫ every decision block a bridge run materialised, by pairKey — read back at materialize for the
		// passport's frameworkFingerprint
		const materialisedDecisionPairKeyList = [];
		const bridgeOnePairing = (bridge, done) => {
			// pairLabel identifies the pairing for the operator (source::hub / source::pairWith / source::family);
			// the version-keyed, producer-suffixed subject is COMPOSED PER EMITTED BLOCK after the bridge runs
			// (multi-block change 2026-07-26 — one invocation may emit several pair-scoped blocks). §7.
			const pairLabel = pairKey(bridge);
			// THE RECIPE NAMES THE BRIDGE. RECIPE_SCHEMA requires it on every bridge, so a recipe that
			// reaches here has one; there is no in-code name standing behind the key any more
			// (polyArch2 §6). The guard is here rather than only in the schema because build() is
			// reachable with a recipe object that never went through validateRecipe (the test seam
			// does exactly that), and a bridge whose name is absent must say so rather than run
			// something nobody asked for. `bridgeName` is the entry's `.bridge` field — the resolvable
			// bridge NAME (was `mapper`; it names a mapping OR a structural producer, so 'mapper' was a
			// misnomer, renamed per design_bridgeResolution_072526 §5).
			const bridgeName = bridge.bridge;
			if (typeof bridgeName !== 'string' || bridgeName.trim() === '') {
				done(
					`bridge ${pairLabel}: bridge is ${
						bridgeName === undefined ? 'not named' : JSON.stringify(bridgeName)
					}. Every bridge entry names its bridge in the recipe — it IS what the bridge does, and ` +
						`there is no default. Nothing was substituted for it.`,
				);
				return;
			}
			const taskList = new taskListPlus();

			// DISPOSE-ON-FAILURE (Item 4), same idiom as phase A: a bridge failure after create must not
			// strand the dependency graph.
			let createdGraph = null;
			let deleteAttempted = false;

			// create means "an empty graph", always. The dependency schema blocks go IN through init's
			// RESTORATION payload in the next task — the producer WALKs the restored nodes.
			taskList.push((args, next) => {
				replay.create({ purpose: 'dependencyGraph' }, (err, depGraph) => {
					if (!err) {
						createdGraph = depGraph;
					}
					next(err ? `create(dep) ${pairLabel}: ${err}` : '', { ...args, depGraph });
				});
			});

			// RESTORE the bridge's dependency bases (source + hub) into the dependency graph, so the producer
			// has real nodes to read: the source standard's elements, the hub's HubReferences and the hub
			// standard's rows all live in these two base blocks (the hub is FOLDED into its own standard's base). A missing
			// dependency base is a recipe/order fault, named — never a silent empty graph (polyArch2 §6).
			taskList.push((args, next) => {
				// RESTORE the pairing's two endpoints (source + hub-or-pairWith) AND the bridge's declared
				// `dependencies` (design_bridgeResolution_072526 §5: "dependencies is what gets loaded to read").
				// For a mapping bridge dependencies is [source, hub] — no change. For a STRUCTURAL bridge it is the
				// whole family, so the THIRD sibling's base is restored too and the producer can resolve crossRefs
				// against the WHOLE family (telling a cross-sibling ref apart from a dangler). Deduped; a missing
				// base is a recipe/order fault, named — never a silent empty graph (polyArch2 §6).
				const dependencyTokens = Array.from(
					new Set(
						[bridge.source, bridge.hub, bridge.pairWith]
							.concat(bridge.dependencies || [])
							.filter((oneToken) => oneToken !== undefined && oneToken !== null && `${oneToken}`.trim() !== ''),
					),
				);
				const missing = dependencyTokens.filter((oneToken) => !baseBlockByToken[oneToken]);
				if (missing.length) {
					next(
						`restore deps ${pairLabel}: dependency base block(s) not forged in this build: ${missing.join(', ')}. ` +
							`A bridge's source and hub must both be forged before it runs; nothing was substituted.`,
					);
					return;
				}
				const schemaBlocks = dependencyTokens.map((oneToken) => baseBlockByToken[oneToken].blockText);
				// ⟪P2-review M-1⟫ the dependency-graph restore carries the SAME resolver as the
				// materialize leg: a bridge's dependency bases now arrive ref-style (every vectorized
				// standard after R-P2-2), and a resolverless restore would hand the bridge a graph
				// whose candidates carry no embedding — the exact path Phase 3's no-reembed contract
				// (G-15) reads. The engine's M-2 refusal is the layer-owned backstop; this is the wire.
				replay.init({ inGraph: args.depGraph, schemaBlocks, storeResolver: vectorStoreResolver }, (err) =>
					next(err ? `restore deps ${pairLabel}: ${err}` : '', args),
				);
			});

			taskList.push((args, next) => {
				// THREAD the recipe's hub token so the producer knows which hub it authors toward. CAPTURE the
				// run report: a deterministic authored producer returns decisionBlock null (-> _exact); an
				// inferred producer returns a frozen decision block (-> _close). The producer suffix is DERIVED
				// from that, then the version-keyed relationship name is composed with the REAL resolved versions.
				// this pairing's inferred inputs (§5.5): rebridge is TRUE only when this pair's source is in the
				// resolved --rebridge scope — the scope match happens HERE, where the recipe pair is known, not
				// guessed in the plugin. config carries the producer's own operational data (the source standard
				// + the REAL resolved versions the forge read; the a4a0da2 rule). An authored producer ignores
				// rebridge/decisionStore/inferenceConfig entirely.
				const thisPairRebridges = pairInRebridgeScope(rebridgeScope, bridge);
				// sourceStandardName — the EXACT declared standardName from the source bundle's
				// parserDescriptor.ini (the one canonical token->name authority; forged `_source` carries
				// this value VERBATIM). Added 2026-07-30 after the EdFi authored-anchor run silently wrote
				// an EMPTY relationship block: the bridge's old CASE-RULE uppercase of the recipe token
				// ('edfi'->'EDFI') matched no `_source: 'EdFi'` node. One canonical source, exact match —
				// never normalize at the comparison site.
				const sourceBundle = components.forger.resolveBundle({ standard: bridge.source });
				if (sourceBundle.error) {
					next(`bridge ${pairLabel}: resolving source bundle for standardName: ${sourceBundle.error}`);
					return;
				}
				// ⟪ctdlHub P5⟫ hubStandardName — the hub bundle's declared standardName, by the same one canonical authority, so the
				// bridge reads exactly its own hub's cards when a graph holds more than one hub (a hub's cards carry hubName = it, I12)
				// ⟪ctdlHub P6, ruling R-3⟫ a STRUCTURAL bridge (familyStandards / pairWith, no hub) maps toward no hub: no hub bundle is
				// resolved and hubStandardName stays absent; its family's standard names are resolved instead, by the same authority
				const hubBundle = bridge.hub === undefined ? null : components.forger.resolveBundle({ standard: bridge.hub });
				if (hubBundle !== null && hubBundle.error) {
					next(`bridge ${pairLabel}: resolving hub bundle for standardName: ${hubBundle.error}`);
					return;
				}
				const familyStandardNameByToken = {};
				// the family is the recipe's familyStandards, or (a single pairWith) its required dependencies; recipe validation makes one present
				const familyTokenList = bridge.hub !== undefined ? [] : bridge.familyStandards !== undefined ? bridge.familyStandards : bridge.dependencies;
				for (let familyIndex = 0; familyIndex < familyTokenList.length; familyIndex++) {
					const familyBundle = components.forger.resolveBundle({ standard: familyTokenList[familyIndex] });
					if (familyBundle.error) {
						next(`bridge ${pairLabel}: resolving family bundle '${familyTokenList[familyIndex]}' for standardName: ${familyBundle.error}`);
						return;
					}
					familyStandardNameByToken[familyTokenList[familyIndex]] = familyBundle.standardName;
				}
				bridgeMaker.run(
					{
						inGraph: args.depGraph,
						bridge: bridgeName,
						// source selects the standard-local bridge search directory
						// (forges/<source>/bridges/) so a standard's bespoke bridge is found; a
						// forges-shared or library bridge resolves without it.
						source: bridge.source,
						hub: bridge.hub,
						applyLabel: RELATION_LABEL,
						rebridge: thisPairRebridges,
						decisionStore,
						judgmentCache,
						matchForensics,
						inferenceConfig,
						config: {
							// bridges[].params — DE-VESTIGIALIZED (2026-07-31, the SIF StudentPersonal trial):
							// a recipe's bridge entry may now carry bridge-specific options (e.g. the SIF
							// bridge's sifObjectScope) and they reach the producer as config keys. Spread FIRST
							// so the orchestrator-owned keys below always win over a recipe collision.
							...(bridge.params || {}),
							// ⟪skipAI WINDOW⟫ --limit/--offset reach every bridge as config, AFTER the recipe's own
							// params spread so an operator's window always wins over a recipe's. Undefined on an
							// ordinary run, which the bridges pass through untouched.
							limit: sourceWindow.limit,
							offset: sourceWindow.offset,
							// ⟪2026-09-10⟫ the named subject set, undefined on an ordinary run.
							subjectStableIdList: sourceWindow.subjectStableIdList,
							sourceStandard: bridge.source,
							sourceStandardName: sourceBundle.standardName,
							sourceVersion: resolvedVersionByToken[bridge.source],
							hubVersion: resolvedVersionByToken[bridge.hub],
							hubStandardName: hubBundle === null ? undefined : hubBundle.standardName,
							// pairWith + its resolved version reach a STRUCTURAL producer (ctdlFamilyStructure) so it
							// knows its sibling pairing endpoint; undefined for a mapping bridge, which ignores them.
							pairWith: bridge.pairWith,
							pairWithVersion: resolvedVersionByToken[bridge.pairWith],
							// familyStandards is the READ scope a structural producer resolves crossRefs against — the
							// whole family, so a cross-sibling ref is told apart from a dangler (the third sibling is
							// among the restored dependency bases). undefined for a mapping bridge, which ignores it.
							familyStandards: bridge.familyStandards || bridge.dependencies,
							// ⟪ctdlHub P6⟫ present ONLY on a hubless (structural) bridge: the framework's closed config list never sees it
							...(bridge.hub === undefined ? { familyStandardNameByToken } : {}),
							// ⟪Build 22 part 2, D18⟫ a MAPPING bridge is told which base blocks it stands on (frozen into a re-judged block,
							// compared on replay) and whether the operator confirmed a changed base for it
							...(bridge.hub === undefined ? {} : { sourceBaseBlockRefId: baseBlockRefIdByToken[bridge.source], hubBaseBlockRefId: baseBlockRefIdByToken[bridge.hub], confirmJudgedBaseChangeBridgeNameList: confirmedJudgedBaseBridgeNameList }),
						},
					},
					(err, runReport) => {
						if (err) {
							next(`bridge ${pairLabel}: ${err}`);
							return;
						}
						// ⟪R0 proof kit, 2026-10-21, trap T1⟫ the framework answers a missing frozen block with zero edges and a status
						// line; a recipe whose kind requires frozen blocks refuses it by name (frozenDecisionBlockRule.js). The key it
						// names is composed by pairKeyFor (the framework's template, pinned) from the versions this build handed the bridge.
						const silentZeroRefusal = frozenDecisionBlockRuleLib.refusalFor({
							recipeName: recipe.recipeName,
							recipeKind: recipe.kind,
							kindRule: RECIPE_KIND_RULE[recipe.kind],
							bridge,
							pairRebridges: thisPairRebridges,
							runReport,
							pairKey: frozenDecisionBlockRuleLib.pairKeyFor({ hubToken: bridge.hub, hubVersion: resolvedVersionByToken[bridge.hub], sourceToken: bridge.source, sourceVersion: resolvedVersionByToken[bridge.source], bridgeName, producerKind: runReport.producer }),
						});
						if (silentZeroRefusal !== '') {
							next(`bridge ${pairLabel}: ${silentZeroRefusal}`);
							return;
						}
						// ⟪Build 22 part 2, D18⟫ what the replay said about the bases it judged: a confirmation is logged with who ran
						// the build; an unprotected replay (a block that records no bases) is counted for the phase summary
						const judgedBaseCheck = runReport && runReport.counts ? runReport.counts.judgedBaseCheck : undefined;
						if (judgedBaseCheck !== undefined && judgedBaseCheck.status === 'confirmedChange') {
							xLog.status(`  [judgedBase] CONFIRMED CHANGE for bridge ${bridgeName} by OS user '${os.userInfo().username}' (--confirmJudgedBaseChange=${confirmedJudgedBaseBridgeNameList.join(',')}): ${judgedBaseCheck.changedList.map((oneChange) => `${oneChange.headerName} ${oneChange.frozen} -> ${oneChange.found}`).join('; ')}`);
						}
						if (judgedBaseCheck !== undefined && judgedBaseCheck.status === 'unprotected') {
							unprotectedReplayList.push(`${bridgeName} (block ${runReport.decisionBlock.decisionBlockHash.slice(0, 12)}…)`);
						}
						// ⟪spend ledger R1⟫ a MAPPING bridge's spend, as its run report counted it: the bridge framework's report carries
						// counts.judgeSpend (asked 0 on a plain build) EXCEPT on its no-frozen-block branch, which states that nothing ran:
						// counts null beside decisionBlock null ("zero edges; nothing judged"). That one shape records no spend; a
						// STRUCTURAL pairing (no hub) judges nothing and reports none; any other mapping report without judgeSpend is
						// refused, never counted as $0.
						const nothingRanReport = Boolean(runReport) && runReport.counts === null && runReport.decisionBlock === null;
						if (bridge.hub !== undefined && !nothingRanReport) {
							if (!runReport || !runReport.counts || !runReport.counts.judgeSpend) {
								next(`bridge ${pairLabel}: the run report carries no counts.judgeSpend; a mapping bridge states what its judge spent (asked 0 when it judged nothing)`);
								return;
							}
							spendLedgerState.bridgeSpendList.push({ bridgeName: bridge.bridge, pairKey: runReport.decisionBlock ? runReport.decisionBlock.pairKey : null, judgeSpend: runReport.counts.judgeSpend });
						}
						// MULTI-BLOCK HARVEST (contract change 2026-07-26). A bridge invocation may emit MORE THAN ONE
						// pair-scoped block. NORMALIZE runReport into a `blocks` array so ONE code path serves both:
						//   * a coordinating producer (ctdlFamilyStructure) returns blocks[] — each with its OWN
						//     applyLabel (the distinct per-pair label it WROTE under) and its pair's firstStandard/
						//     secondStandard TOKENS, so build.js version-keys EACH block on its own two endpoints;
						//   * a single-block mapping bridge (ctdlAuthoredBridge, semanticBridge) returns NO blocks[];
						//     the degenerate list-of-one is synthesized from the top-level status, its endpoints
						//     falling back to the RECIPE (hub/source or source/pairWith) exactly as before.
						const emittedBlocks = Array.isArray(runReport.blocks) && runReport.blocks.length
							? runReport.blocks
							// ⟪JOB 5b⟫ the degenerate list-of-one carries the run's loaded summary too. A single-block
							// bridge writes through the same door; if only the blocks[] path carried the expectation,
							// the commoner shape would silently keep needing an exemption. (phase B6) The harvest's edge
							// types ride the same way, for the same reason.
							: [{ applyLabel: RELATION_LABEL, firstStandard: undefined, secondStandard: undefined, producer: runReport.producer, decisionBlock: runReport.decisionBlock, loadedConservationSummary: runReport.loadedConservationSummary, harvestEdgeTypeList: runReport.harvestEdgeTypeList }];
						next('', { ...args, emittedBlocks });
					},
				);
			});

			// HARVEST-AND-ADD EACH emitted block into its OWN version-keyed, pair-scoped manifest member. The
			// three CTDL-family pairings (or the one mapping block) are harvested in the order the producer
			// emitted them (S11: root-first then lexicographic for the family). eachSeries sequences the
			// unknown-length block list; a failure on any block names its label and aborts the pairing.
			taskList.push((args, next) => {
				eachSeries(
					args.emittedBlocks,
					(oneBlock, blockDone) => {
						if (oneBlock && oneBlock.decisionBlock && typeof oneBlock.decisionBlock.pairKey === 'string') {
							materialisedDecisionPairKeyList.push(oneBlock.decisionBlock.pairKey);
						}
						// THE PRODUCER DECLARES ITS OWN KIND (polyArch2 §6). A named producer is BELIEVED iff the
						// vocabulary registers a suffix for it (authored/inferred/structural — one data row, no edit
						// here). Only a silent producer is inferred from decisionBlock (null -> authored/_exact;
						// non-null -> inferred/_close), preserving the two-producers-per-pair distinction.
						const producer =
							oneBlock && vocabulary.suffixForRelationshipProducer(oneBlock.producer)
								? oneBlock.producer
								: oneBlock && oneBlock.decisionBlock != null
									? 'inferred'
									: 'authored';
						// VERSION-KEY ON BOTH ENDPOINTS, ROOT-FIRST. A multi-block producer supplies the pair's two
						// TOKENS (root-first then lexicographic); a single mapping block falls back to the recipe
						// (hub_rel_source for a mapping bridge, source_rel_pairWith for a structural pair). Both
						// endpoints carry their REAL resolved version (the a4a0da2 rule), looked up per token.
						const nameFirst =
							oneBlock.firstStandard !== undefined
								? oneBlock.firstStandard
								: bridge.hub !== undefined
									? bridge.hub
									: bridge.source;
						const nameSecond =
							oneBlock.secondStandard !== undefined
								? oneBlock.secondStandard
								: bridge.hub !== undefined
									? bridge.source
									: bridge.pairWith;
						const composed = vocabulary.relationshipSubject({
							hubStandard: nameFirst,
							hubVersion: resolvedVersionByToken[nameFirst],
							sourceStandard: nameSecond,
							sourceVersion: resolvedVersionByToken[nameSecond],
							producer,
							// THE OPT-IN DISCRIMINATOR, CARRIED ON THE BLOCK (Phase 7). The orchestrator never sees a
							// plugin declaration — it hands bridgeMaker a NAME and gets back a runReport — so the
							// declared value rides out on each blocks[] entry and is passed straight through here.
							// `undefined` when the plugin declares nothing, which is every plugin but one, and the
							// composer's undefined path returns the string it returned before this parameter existed.
							discriminator: oneBlock.subjectDiscriminator,
						});
						if (composed.error) {
							blockDone(`bridge ${pairLabel}: ${composed.error}`);
							return;
						}
						const oneSubject = composed.subject;
						const blockLabel = oneBlock.applyLabel || RELATION_LABEL;
						// (phase B6) THE PRODUCER STATES THE EDGE TYPES IT WROTE, and the harvest takes those alone.
						// Selecting by endpoint label only took every edge between two stamped nodes, which under
						// fan-out includes the source's own Field -HAS_CHILD-> Field base edges (D2 FINDING 1).
						// No list is refused rather than harvested untyped: an untyped relationship harvest is the
						// defect itself, and a dropped thread must not quietly restore it.
						if (!Array.isArray(oneBlock.harvestEdgeTypeList)) {
							blockDone(`bridge ${pairLabel}: block '${blockLabel}' carries no harvestEdgeTypeList — the producer must state the relationship types it wrote; the harvest does not select by endpoint label alone`);
							return;
						}
						replay.harvest(
							{
								inGraph: args.depGraph,
								selectionLabels: [blockLabel],
								edgeTypeList: oneBlock.harvestEdgeTypeList,
								// ⟪JOB 5b⟫ THE EXEMPTION IS GONE. JOB 2 declared NOT_LOADED_THROUGH_INIT here because
								// bridgeMaker writes through lib/bridge-framework/graphWriter rather than
								// replayManager.init, so no init-captured loaded set existed. One now does: the
								// bridge writer accumulates what it merged and returns it on close, and it is
								// threaded here per emitted block. This seam is GATED, not exempted.
								//
								// NO SILENT EXEMPTION IF IT IS ABSENT. An undefined here makes compareConservation
								// REFUSE BY NAME rather than pass, which is the point: a thread that got dropped
								// must not be indistinguishable from a seam that legitimately has nothing to
								// compare. Do not restore the exemption to quiet that refusal — find the drop.
								conservationExpectation: oneBlock.loadedConservationSummary,
								// ⟪ctdlHub P6, ruled⟫ a structural block is harvested by its CROSS-SOURCE PAIR (the engine's pair selector:
								// edges between two different _source of the pair), never by label: its edge types are native ones, which a
								// label harvest would also take from inside one standard. Passed only when the producer's block carries it.
								...(oneBlock.crossSourcePair === undefined ? {} : { crossSourcePair: oneBlock.crossSourcePair }),
								// ⟪campaign P3, W-C-6⟫ the relationship header names its PAIR, the pretty versions and the producer
								// (SCHEMA_BLOCK_HEADER_FIELD_LIST_BY_KIND); its subject is re-composed from them, discriminator
								// included. Before P3 standardKey held the whole subject here.
								header: {
									blockType: 'relationship',
									pairA: nameFirst,
									pairAVersion: resolvedVersionByToken[nameFirst],
									pairB: nameSecond,
									pairBVersion: resolvedVersionByToken[nameSecond],
									producer,
									discriminator: oneBlock.subjectDiscriminator,
									// SECOND SITE of the missing-embedding-header defect (2026-07-26). A bridged
									// node is an embedded base node, so a relationship block that carries it must
									// declare the SAME embedding width/model as the bases, or the materialize
									// restore gate refuses it (this is why --vectorize=false sailed through and
									// --vectorize=true failed at manifest[3]). stableUriPropertyName is
									// deliberately OMITTED: these nodes were already replayed, so shapeNode
									// round-trips them off the stored stableId ("re-extract byte-identical").
									// undefined on --vectorize=false, when the optional fields drop.
									embeddingModelVersion: buildEmbeddingModelVersion,
									embeddingEncoding: 'base64',
									embeddingDtype: 'float32',
									embeddingByteOrder: 'little-endian',
									embeddingDims: buildEmbeddingDims,
								},
							},
							(harvestErr, schemaBlock) => {
								if (harvestErr) {
									blockDone(`harvest relationships ${pairLabel}: ${harvestErr}`);
									return;
								}
								// ⟪JOB 6a⟫ the bridge seam's conservation verdict, written the same way the base
								// seam's is — one artifact per harvested block, named by content address.
								const relationshipArtifactRefusal = writeConservationArtifact({ buildReportsDirPath, schemaBlock });
								if (relationshipArtifactRefusal) {
									blockDone(`harvest relationships ${pairLabel}: ${relationshipArtifactRefusal}`);
									return;
								}
								// ⟪campaign P3, W-C-7⟫ a relationship row names its primary (hub, pairA) version and the two base blocks
								// it was built over; a base whose refId this build never recorded is refused by name, never guessed
								const requiredBaseRefIdList = [baseBlockRefIdByToken[nameFirst], baseBlockRefIdByToken[nameSecond]];
								if (requiredBaseRefIdList.some((oneRefId) => typeof oneRefId !== 'string')) {
									blockDone(`add relationship ${pairLabel}: the base block of ${nameFirst} or ${nameSecond} has no recorded refId in this build (${JSON.stringify(baseBlockRefIdByToken)}); a relationship block cannot name the bases it requires`);
									return;
								}
								manifest.add(
									{
										subject: oneSubject,
										kind: 'relationship',
										version: resolvedVersionByToken[nameFirst],
										requires: requiredBaseRefIdList.slice().sort(),
										description: `relationship schema block for ${oneSubject}, bridged by bridge '${bridgeName}' from recipe '${recipe.recipeName}'`,
										schemaBlock,
									},
									(addErr, addReport) => {
										if (addErr) {
											blockDone(`add relationship ${pairLabel}: ${addErr}`);
											return;
										}
										xLog.status(
											`  [C] bridge ${pairLabel} (bridge=${bridgeName}) -> relationship ${oneSubject} ${addReport.schemaBlockRefId}`,
										);
										blockDone('');
									},
								);
							},
						);
					},
					(eachErr) => next(eachErr || '', args),
				);
			});

			taskList.push((args, next) => {
				deleteAttempted = true;
				replay.delete(args.depGraph, (err) => next(err || '', args));
			});

			pipeRunner(taskList.getList(), {}, (err) => {
				if (err && createdGraph && !deleteAttempted) {
					replay.delete(createdGraph, (deleteErr) => {
						done(
							deleteErr
								? `${err} (its dependency graph '${createdGraph.graphName}' also failed to dispose and is leaking: ${deleteErr})`
								: err,
						);
					});
					return;
				}
				done(err || '');
			});
		};

		// refuseCollidingBridgeDeclarations — THE PRE-SPEND CHECK (SPEC §3.7, placement amended by RULING
		// FJ-P7-1). The manifest editor already refuses a duplicate subject, but it does so at `manifest.add`,
		// which is reached AFTER the colliding bridge's entire judge run: on a real judge that is a paid spend
		// thrown away to learn something the recipe stated up front. This answers the same question from the
		// DECLARATIONS alone — and, under FJ-P7-1, BEFORE PHASE A, so a colliding recipe costs neither a forge
		// nor a judge.
		//
		// IT DELIBERATELY DOES NOT COMPOSE SUBJECTS, AND THAT IS WHAT LETS IT RUN THIS EARLY. Subjects need
		// resolved versions, and versions are not resolved until phase A has forged or reused every base — so a
		// subject-level check could not run before phase A at all. The TUPLE it compares is the part that IS
		// knowable at declaration time: (hub, source, producerKind,
		// subjectDiscriminator). Two bridges agreeing on all four WILL compose one subject whatever the versions
		// turn out to be, because every remaining term is shared. That makes this check sound without being
		// complete, and it is stated that way rather than sold as a subject check.
		//
		// MAPPING BRIDGES ONLY. A structural pairing carries `pairWith` and no `hub`; its subject is composed
		// from a different pair of tokens, so pooling the two kinds would compare tuples that are not
		// commensurable. Excluded by the presence of `hub`, which is the same discriminator phase C's own
		// nameFirst/nameSecond resolution uses.
		const refuseCollidingBridgeDeclarations = () => {
			const mappingBridgeList = bridges.filter((oneBridge) => oneBridge.hub !== undefined);
			// A COMPONENT THAT CANNOT DESCRIBE IS REFUSED BY NAME, NOT TOLERATED. describeBridge is part of the
			// declared bridgeMaker interface, so a component lacking it is non-conforming — and the one thing this
			// must never do is skip the check and let the build proceed, because a pre-spend gate that silently
			// does not run is worse than no gate: it reads as "no collision" to everyone downstream. Reaching this
			// with mapping bridges to check and no way to check them is a refusal.
			if (mappingBridgeList.length > 0 && typeof bridgeMaker.describeBridge !== 'function') {
				return (
					`the bridgeMaker component does not expose describeBridge, so recipe ` +
					`'${recipe.recipeName}' cannot be checked for colliding bridge declarations before any forge or ` +
					`judge spend. describeBridge is a DECLARED member of COMPONENT_SHAPES.bridgeMaker ` +
					`(apps/graph-builder/interfaces.js); a component missing it is non-conforming. The check is never ` +
					`skipped silently — a pre-spend gate that does not run reads as "no collision" to everything after it.`
				);
			}
			const describedList = [];
			for (let bridgeIndex = 0; bridgeIndex < mappingBridgeList.length; bridgeIndex++) {
				const oneBridge = mappingBridgeList[bridgeIndex];
				const described = bridgeMaker.describeBridge({ bridgeName: oneBridge.bridge, source: oneBridge.source });
				if (described.error) {
					// A DELIBERATE BEHAVIOUR CHANGE, NAMED (review finding C-3, RULING FJ-P7-2 item 2). Before
					// Phase 7 a recipe naming an unregistered bridge FORGED EVERY BASE and then failed inside
					// bridgeMaker.run in phase C. Under FJ-P7-1 the declaration read happens before phase A, so the
					// same recipe is now refused before a single forge runs. Strictly better, and OUTSIDE the
					// backward-compatibility claim, which is scoped to subjects, block ids, manifests and fixtures —
					// not to when an already-broken recipe learns it is broken.
					//
					// The refusal names the BRIDGE and the SOURCE it was looked up under, then carries the registry's
					// own message VERBATIM. Verbatim on purpose: test-bgReg pins that text, and a wrapper that
					// paraphrased it would break a gate while looking like an improvement.
					return `recipe '${recipe.recipeName}' names bridge '${oneBridge.bridge}', which is not registered for source '${oneBridge.source}' — refused before phase A, so no base was forged for a recipe that cannot run. ${described.error}`;
				}
				describedList.push({ hub: oneBridge.hub, ...described.description });
			}
			// THE RULE ITSELF LIVES IN A PURE MODULE so its red twins exercise the rule rather than a copy of it
			// (the genesisGuard.js / batchWindowVerdict.js precedent). This function keeps only the IMPURE half:
			// one describeBridge lookup per mapping bridge.
			return bridgeCollisionRuleLib.collisionRefusalFor({ recipeName: recipe.recipeName, describedBridgeList: describedList });
		};

		// ⟪Build 22 part 2, D18⟫ the decision blocks this build replayed without recorded bases, said once at the end of phase C
		const unprotectedReplayList = [];
		const phaseC = (done) =>
			eachSeries(bridges, bridgeOnePairing, (...phaseCResultList) => {
				if (unprotectedReplayList.length > 0) {
					xLog.status(`  [judgedBase] ${unprotectedReplayList.length} decision block(s) replayed UNPROTECTED (no judged base ids recorded; a re-forged source or hub would not be noticed): ${unprotectedReplayList.join(', ')}`);
				}
				done(...phaseCResultList);
			});

		// ---- Finish: compose the manifest, then materialize the eval golden ----
		const composeAndMaterialize = () => {
			const memberCount = manifest.members().length;

			// refId() REFUSES an empty membership by throwing, and it is right to: the address of an
			// empty membership is a constant every empty manifest would share. The orchestrator answers
			// for its own recipe rather than letting that throw escape a callback-shaped API.
			if (memberCount === 0) {
				callback(
					`compose failed: recipe '${recipe.recipeName}' produced no schema blocks, so there is ` +
						`no manifest to address. A build that materializes nothing and reports success is ` +
						`the failure this refuses to be.`,
				);
				return;
			}

			// ⟪educoreOntologyForge P4⟫ manifestOrderRules.json on the members AS ADDED (D11); build() is reachable without validateRecipe
			const orderRefusal = manifestOrderRule.manifestOrderRefusalOf({ memberList: manifest.members(), judgedText: `the build of recipe '${recipe.recipeName}'` });
			if (orderRefusal) {
				callback(`compose failed: ${orderRefusal}`);
				return;
			}

			const manifestId = manifest.refId();
			xLog.status(`  [compose] manifest ${manifestId} -- ${memberCount} members`);

			// materialize the eval golden FROM the composed manifest. Held as a named continuation so the
			// SAVE below can gate it: the manifest is persisted at compose time, then this runs.
			const materializeFromManifest = () =>
			manifest.schemaBlocks((blocksError, resolvedSchemaBlocks) => {
				if (blocksError) {
					callback(`compose failed: ${blocksError}`);
					return;
				}
				// the shared materialize/restore tail (also used by -replay). create is MONOMORPHIC, the
				// RESTORATION init carries no applyLabels, and a mid-fill failure disposes the eval graph
				// rather than stranding it — all of that lives in materializeSchemaBlocks now.
				frameworkFingerprintListFor({ decisionStore, pairKeyList: materialisedDecisionPairKeyList }, (fingerprintError, frameworkFingerprintList) => {
				if (fingerprintError) {
					callback(fingerprintError);
					return;
				}
				materializeSchemaBlocks(
					{
						frameworkFingerprintList,
						xLog,
						replay,
						resolvedSchemaBlocks,
						manifestId,
						memberCount,
						// R-1 needs the recipe's standards: one of them may declare the fidelity gate.
						standardTokens: (recipe.standards || []).map((one) => one.token),
						commandLineParameters: process.global && process.global.commandLineParameters,
						// ⟪R-P2-1⟫ the injected-or-real fidelity gate, resolved once at the top of build()
						fidelityGateRunner,
						embeddingCoverageGateRunner,
						forgeCensusGateRunner,
						forgeCensusSpec: { expectationList: forgeCensusExpectationList },
						ontologyShapesGateRunner: deps.ontologyShapesGateRunner || ontologyShapesGateLib.runOntologyShapesGate,
						ontologyShapesSpec: { memberList: manifest.members() },
						buildRecipeHash: manifest.recipeHash(),
						// ⟪R-P2-2⟫ the same per-build resolver the harvest used — restore stamps each
						// ref-carrying node's vector back onto its graph node
						storeResolver: vectorStoreResolver,
						// ⟪graphSelfDoc Phase 5⟫ READ-ONLY store access for the manifest recipe.
						storeReader: standardsDatabase,
						// ⟪RT-13⟫ the stage runner + the 'build' spec: the descriptor-composed roster,
						// the recipe's enablement, and the build's own run directory for the verdicts
						// and the certification summary (RT-6: the verdict lands with the build outputs).
						roundTripStageRunner,
						finishReportFilePath: path.join(buildReportsDirPath, 'finishReport.json'),
						roundTripStageSpec: {
							mode: 'build',
							enabled: roundTripStageEnabled,
							disabledReason: roundTripStageDisabledReason,
							roster: roundTripValidatorRoster,
							outputDirPath: buildReportsDirPath,
						},
					},
					callback,
				);
				});
			});

			// PERSIST THE MANIFEST AT COMPOSE TIME — the change that makes a -build ALWAYS write a manifest
			// that regenerates the graph it just built. The manifest IS the compose artifact (the named,
			// ordered membership); until 2026-07-25 a -build composed it and materialized from it but never
			// called save(), so the manifests/manifestBlocks tables stayed EMPTY and the graph could not be
			// regenerated from storage. save() assembles the membership from the manifest's own state and
			// writes it through standardsDatabase.saveManifest, which addresses BY that membership — so a
			// re-run over the same blocks dedups onto the manifest already there rather than erroring or
			// duplicating. A save failure is NAMED through the callback, never stranded past this
			// callback-shaped API, the same idiom as the dispose-on-failure handling above. Saved BEFORE
			// materialize because the manifest is the compose artifact, not a by-product of materializing.
			manifest.save((saveError) => {
				if (saveError) {
					callback(`compose failed: persisting the manifest ${manifestId}: ${saveError}`);
					return;
				}
				// No separate phase marker: persistence is a sub-step of COMPOSE, not a distinct phase, and
				// the compose line above already named this manifest. A second '[compose]' token would make
				// the pipeline look like it composed twice.
				materializeFromManifest();
			});
		};

		// ⟪RT-13.1 / R-WO-16⟫ COMPOSE THE VALIDATOR ROSTER FIRST — before a single container is
		// provisioned or a credit spent. The roster is read from the same parserDescriptor.ini
		// authority the forge roster uses (components.forger.resolveBundle — injectable, so the
		// hermetic suites drive it with doubles), and a DECLARED-BUT-MISSING validator refuses the
		// build here, on every build, stage on or off: a descriptor naming a file that does not
		// load is a broken bundle self-description regardless of whether anyone was about to run
		// it. An UNRESOLVABLE bundle is NOT refused here — the forger's own phase-A refusal is the
		// incumbent error for that case and keeps firing exactly as it always has.
		roundTripStageLib.composeValidatorRoster(
			{
				standardTokens: standards.map((one) => one.token),
				bundleResolver: components.forger.resolveBundle,
				// ⟪lane DES⟫ every recipe layer is a declared round trip of its own; resolving it here is also the pre-spend
				// check that the kit declares the layer at all (refused before a single forge)
				layerList: recipeLayerList.map((oneLayer) => ({ standardToken: oneLayer.standard, layerKey: oneLayer.layer })),
				layerResolver: ({ standardToken, layerKey }) => {
					const bundle = components.forger.resolveBundle({ standard: standardToken });
					if (bundle.error) {
						return { error: bundle.error };
					}
					const resolvedLayer = layerFramework.resolveLayer({ bundleDir: bundle.bundleDir, layerKey });
					return resolvedLayer.error ? { error: resolvedLayer.error } : { standardName: `${bundle.standardName} layer ${layerKey}`, validatorPath: resolvedLayer.roundTripValidatorPath, snapshotDirPath: resolvedLayer.snapshotDirPath };
				},
			},
			(rosterError, composedRoster) => {
				if (rosterError) {
					callback(`graphBuilder build: ${rosterError}`);
					return;
				}
				roundTripValidatorRoster = composedRoster;
				// RULING FJ-P7-1 (supervisor FROZEN_JOURNEY, 2026-08-29) — A DELIBERATE DEVIATION FROM SPEC §3.7,
				// which placed this check "before phase C". It runs BEFORE PHASE A instead. The check reads
				// DECLARATIONS ONLY — no resolved version, no per-block producer, nothing phase A produces — so
				// nothing made it late except the spec's own wording, and refusing before the FORGE spend is
				// strictly better than refusing before the judge spend. A recipe that cannot compose distinct
				// relationship subjects is wrong at the moment it is read, not at the moment it is paid for.
				const declarationCollisionRefusal = refuseCollidingBridgeDeclarations();
				if (declarationCollisionRefusal !== '') {
					callback(`graphBuilder build: ${declarationCollisionRefusal}`);
					return;
				}
				phaseA((phaseAError) => {
					if (phaseAError) {
						callback(`phase A (forge) failed: ${phaseAError}`);
						return;
					}
					phaseC((phaseCError) => {
						if (phaseCError) {
							callback(`phase C (bridge) failed: ${phaseCError}`);
							return;
						}
						composeAndMaterialize();
					});
				});
			},
		);
	});
};

// replay — regenerate a graph FROM A STORED MANIFEST, with NO forging and NO bridge runs. This is
// what makes a persisted manifest a usable reproducibility artifact: given a standards database
// (blocks + manifest) and a manifest refId, OPEN the manifest, RESOLVE its member schema blocks, and
// RESTORE them into a fresh DEV_ eval graph — the SAME materialize/restore tail a -build runs after
// it composes (materializeSchemaBlocks), and nothing else. NO forger, NO bridgeMaker, NO decision
// store, NO Voyage/LLM: replay reads what a build already wrote and rebuilds exactly that graph.
//
//   replay({ manifestRefId }, { xLog, standardsDatabase, components? }, callback)
//       -> callback('', { manifestId, boltUrl, memberCount })
//
// Every refusal fires BY NAME (polyArch2 §6), never a silent empty graph:
//   * a missing standardsDatabase and a missing/blank manifestRefId are refused HERE, before a
//     component is constructed;
//   * a refId absent from the manifests table is refused by manifestEditor.open (it will not hand
//     back an empty manifest indistinguishable from an emptied one);
//   * a member block absent from the blocks table is refused by manifest.schemaBlocks (it refuses a
//     partial membership rather than materializing a graph that looks whole and is not).
// The manifestId returned is the refId the caller asked for and the store was found under — the
// honest answer to "which manifest did this reproduce", echoed so the caller can confirm the match.
const replay = ({ manifestRefId } = {}, deps = {}, callback) => {
	const { xLog, standardsDatabase } = deps;
	const components = { ...defaultComponents, ...(deps.components || {}) };

	// the store gate is also the safety interlock, exactly as it is for build(): a replay with nowhere
	// to READ has nothing to reproduce, and getManifest is the door every step below goes through.
	if (!standardsDatabase || typeof standardsDatabase.getManifest !== 'function') {
		callback(
			`graphBuilder replay: a standardsDatabase is REQUIRED in deps and has no default. A replay ` +
				`OPENS a stored manifest and resolves its member blocks from the store; a replay with ` +
				`nowhere to read has nothing to reproduce.`,
		);
		return;
	}
	if (isBlank(manifestRefId)) {
		callback(
			`graphBuilder replay: a manifestRefId is REQUIRED and has no default — it names the stored ` +
				`manifest to reproduce, and there is nothing to open without it.`,
		);
		return;
	}

	const replayEngine = components.replayManager();
	const manifestEditor = components.manifestEditor({ standardsDatabase });

	// open() loads the stored membership by refId and REFUSES an absent one by name; it also disables
	// add, which a replay never wants — an opened manifest is immutable by design.
	manifestEditor.open({ manifestRefId }, (openError, manifest) => {
		if (openError) {
			callback(`graphBuilder replay: ${openError}`);
			return;
		}

		const memberCount = manifest.members().length;
		// the refId the caller asked for IS the manifest's identity; echo it rather than recompute one
		// that could only ever be equal or a lie.
		const manifestId = manifestRefId;
		xLog.status(`  [replay] manifest ${manifestId} -- ${memberCount} member(s)`);

		manifest.schemaBlocks((blocksError, resolvedSchemaBlocks) => {
			if (blocksError) {
				callback(`replay failed: ${blocksError}`);
				return;
			}
			materializeSchemaBlocks(
				{
					xLog,
					replay: replayEngine,
					resolvedSchemaBlocks,
					manifestId,
					memberCount,
					// ⟪R-P2-1⟫ same seam as build(): an injected runner, else the REPLAY runner — a replay forges
					// nothing, so its row says replay (campaign P2, R1 finding; it used to hand the real gate no
					// tokens and record that CEDS was absent from a graph that holds it)
					fidelityGateRunner: deps.fidelityGateRunner || runReplayFidelityGate,
					embeddingCoverageGateRunner: deps.embeddingCoverageGateRunner || embeddingCoverageGateLib.runEmbeddingCoverageGate,
					forgeCensusGateRunner: deps.forgeCensusGateRunner || forgeCensusGateLib.runForgeCensusGate,
					// a -replay forged nothing: no forge counts to compare
					forgeCensusSpec: null,
					ontologyShapesGateRunner: deps.ontologyShapesGateRunner || ontologyShapesGateLib.runOntologyShapesGate,
					ontologyShapesSpec: { memberList: manifest.members() },
					// ⟪R-P2-2⟫ a -replay of stored ref-style blocks resolves vectors from the same
					// canonical home (deps-injectable for tests, real resolver by default)
					storeResolver:
						deps.vectorStoreResolver ||
						makeVectorStoreResolver({ supportStoreFilePath: standardsDatabase.databaseFilePath }),
					// ⟪graphSelfDoc Phase 5⟫ READ-ONLY store access for the manifest recipe.
					storeReader: standardsDatabase,
					// ⟪RT-13 / R-WO-19⟫ the stage is NOT APPLICABLE to -replay (the round trip
					// belongs to the build that composed the manifest) — and that non-run is
					// VISIBLE: the runner prints the disposition line rather than silently
					// skipping. Same runner seam as build().
					roundTripStageRunner: deps.roundTripStageRunner || roundTripStageLib.runRoundTripStage,
					roundTripStageSpec: { mode: 'replayNotApplicable' },
					// a replay materialises stored blocks and runs no bridge: no decision block header is read
					frameworkFingerprintList: [],
					// a -replay has no run directory: the finish report reaches the log only
					finishReportFilePath: null,
				},
				callback,
			);
		});
	});
};

// makeVectorStoreResolver is RETURNED so its refusals can be gated directly. Under the single-file
// ruling it REQUIRES a supportStoreFilePath and still validates the standardKey through the forge-bundle
// authority; both refusals are reachable only by holding the resolver itself, and a refusal no test can
// reach is a refusal nobody has seen work.
return { build, replay, defaultComponents, makeVectorStoreResolver };
};

// END OF moduleFunction() ============================================================

// -----
// refuseHublessReuseUnderDeriveHub — INVARIANT I7b (SPEC-hubKitRole-082826.md §4.2 [R2 F4]),
// landed Phase 2a. --reuseForgedBlocks resolves a stored block BY SUBJECT — a name, a slot — and the
// only inspection the reuse path makes of the block TEXT is JSON.parse of its FIRST LINE, read for
// embedding identity. It never asked whether the block carries a hub.
//
// That was reachable, not theoretical. recipes/cedsOnlyRoundTrip.recipe.jsonc declares "hubs": [], so
// a HUBLESS ceds@14_0_0_0_base is a legitimate store entry; findBlockBySubject orders by createdAt
// DESC, so the MOST RECENT block for a subject wins on RECENCY and fitness is never consulted. A
// hubless build followed by a hub build with reuse on therefore handed back the hubless block,
// deriveHub never ran, and every bridge targeting the CEDS hub ran against ZERO CARDS while
// reporting success. Phase 0 forged both blocks and proved the pair exists.
//
// PURE: text in, string out. '' means ADMITTED. Exported as a static per this module's own idiom so
// the refusal is provable directly, without standing up the whole build pipeline.
//
// The discriminator matches the QUOTED label, not the bare word: HubDefinition is a node line
// {"kind":"node",…,"labels":[…,"HubDefinition",…]}, and a bare-word match would also hit prose inside
// a property value and make the discriminator lie.
const HUB_DEFINITION_LABEL_PATTERN = /"HubDefinition"/;
const refuseHublessReuseUnderDeriveHub = ({ deriveHub, reusedBlockText, subject } = {}) => {
	if (!deriveHub) {
		return ''; // a hubless recipe reusing a hubless block is CORRECT and must keep working
	}
	const text = typeof reusedBlockText === 'string' ? reusedBlockText : `${reusedBlockText}`;
	if (HUB_DEFINITION_LABEL_PATTERN.test(text)) {
		return '';
	}
	return (
		`build: REFUSED — the recipe declares a hub for '${subject}' (deriveHub) and ` +
		`--reuseForgedBlocks matched a STORED BLOCK THAT CARRIES NO HubDefinition. Reuse resolves by ` +
		`SUBJECT and by RECENCY, never by fitness, so a hubless block forged under a "hubs": [] recipe ` +
		`legitimately occupies the same subject name. Reusing it would skip hub derivation silently and ` +
		`every bridge targeting this hub would then run against ZERO cards while reporting success. ` +
		`Forge it (drop --reuseForgedBlocks) or point the store at a hub-bearing block for '${subject}'. ` +
		`Nothing was substituted.`
	);
};

// defaultComponents is RETURNED in the API (not a static) so test-interfaces can assert the
// orchestrator's DEFAULTS are the real modules themselves — the gate that replaces "the stub set
// conforms too", which passed for a year while the arguments drifted underneath it.
module.exports = moduleFunction({ moduleName });
// pure helpers exported as statics so the rebridge-scope resolution + per-pair scope match can be gated
// directly (§6 no-silent-default), without standing up the whole build pipeline.
module.exports.refuseHublessReuseUnderDeriveHub = refuseHublessReuseUnderDeriveHub;
// ⟪R0 proof kit, 2026-10-21⟫ the version a standard resolves to, read by the no-rebuild digest gate so it composes pairKeys from
// the SAME arithmetic phase A uses (forger.getVersionStamp → explicitVersionFrom), not a copy of it
module.exports.explicitVersionFrom = explicitVersionFrom;
// ⟪lane R, 2026-10-05⟫ the fidelity row's producer and its wiring, exported as statics so the three states (skipped,
// pass, passWithAllowedLoss) are gated through the real materialize tail with hermetic doubles (test-fidelityAttestation)
module.exports.runDeclaredFidelityGate = runDeclaredFidelityGate;
module.exports.runReplayFidelityGate = runReplayFidelityGate;
module.exports.materializeSchemaBlocks = materializeSchemaBlocks;
// ⟪campaign P2, W-A-3⟫ the decision blocks' framework fingerprints for the passport, gated directly (test-frameworkFingerprintList)
module.exports.frameworkFingerprintListFor = frameworkFingerprintListFor;
module.exports.roundTripRowFor = roundTripRowFor;
module.exports.finishReportLogLinesFor = finishReportLogLinesFor;
module.exports.FINISH_REPORT_LOG_FIELD_LIST = FINISH_REPORT_LOG_FIELD_LIST;
module.exports.fidelityAttestationFaultFor = fidelityAttestationFaultFor;
module.exports.failedGateRefusalFor = failedGateRefusalFor;
module.exports.GATE_ATTESTATION_ROWS_FILE_NAME = GATE_ATTESTATION_ROWS_FILE_NAME;
module.exports.resolveRebridge = resolveRebridge;
module.exports.pairInRebridgeScope = pairInRebridgeScope;
module.exports.rebridgeScopeRefusalFor = rebridgeScopeRefusalFor;
module.exports.rebridgeScopeIsActive = rebridgeScopeIsActive;
// the real-vs-stub reranker SELECTION seam (P3b), exported so the factory choice is gated directly: a stub is
// used when injected, a real client is minted (via the injected/default factory) for an active --rebridge.
module.exports.resolveInferenceConfig = resolveInferenceConfig;
module.exports.resolveSpendLedgerConfig = resolveSpendLedgerConfig;
module.exports.spendMeteredInferenceConfigFor = spendMeteredInferenceConfigFor;
// ⟪skipAI⟫ exported for its hermetic gate — the rule resolution is refuse-by-name logic worth
// exercising directly rather than only through a full build.
module.exports.resolveDebugJudge = resolveDebugJudge;
// ⟪lane REFORGE⟫ the --judgeCacheOnly resolution, its refusals and its wrapper, gated directly (test-judgeCacheOnly)
module.exports.resolveJudgeCacheOnly = resolveJudgeCacheOnly;
module.exports.judgeCacheOnlyRefusalFor = judgeCacheOnlyRefusalFor;
module.exports.cacheOnlyJudgeClientFor = cacheOnlyJudgeClientFor;
module.exports.JUDGE_CACHE_ONLY_MISS_TAG = JUDGE_CACHE_ONLY_MISS_TAG;
module.exports.resolveSourceWindow = resolveSourceWindow;
module.exports.resolveReuseForgedBlocks = resolveReuseForgedBlocks;
// ⟪P2-review S-2⟫ the heap gate, exported as a static so its refusal is provable with an
// injected limit — never by shrinking a real process's heap.
module.exports.resolveHeapAdequacy = resolveHeapAdequacy;
// ⟪Phase 4 K3b⟫ the build-log root resolver, exported as a static so its precedence and its
// refusal of an empty value are gated directly (test-build) — and so the suite can point every
// real build at a scratch root instead of the canonical dataStores/buildLogs home.
module.exports.resolveBuildLogsDirPath = resolveBuildLogsDirPath;
module.exports.BUILD_LOGS_SETTING = BUILD_LOGS_SETTING;
module.exports.resolveJudgeProviderConfigFilePathByProviderName = resolveJudgeProviderConfigFilePathByProviderName;
// ⟪Build 22 part 2, D18⟫ the --confirmJudgedBaseChange resolution and its recipe check, gated directly (test-judgedBaseFlag)
module.exports.resolveConfirmJudgedBaseChange = resolveConfirmJudgedBaseChange;
module.exports.confirmJudgedBaseChangeRefusalFor = confirmJudgedBaseChangeRefusalFor;
// ⟪F-4, Build 3⟫ the --approveStaleHitReask resolution and its recipe check, gated directly (test-approveStaleHitReaskFlag)
module.exports.resolveApproveStaleHitReask = resolveApproveStaleHitReask;
module.exports.approveStaleHitReaskRefusalFor = approveStaleHitReaskRefusalFor;
