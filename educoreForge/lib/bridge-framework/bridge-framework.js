'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// bridge-framework.js — THE Bridge Framework: the factory + the object (SPEC-bridgeFramework-v1.md §3), the
// pipeline run(spec, callback) (§5), and the re-exports the surface names (§3.3).
//
//   const bridgeFramework = require('<lib>/bridge-framework/bridge-framework')({ graphReaderFactory, graphWriterFactory,
//                                                                                pluginRegistry, xLog?, conflictDetector? });
//   bridgeFramework.run(spec, callback)      // EXACTLY as build.js Phase C calls bridgeMaker.run
//   bridgeFramework.describeBridge({ bridgeName, source }) -> { description } | { error }   // SYNCHRONOUS
//       READS a registered plugin's declaration WITHOUT running it: { bridgeName, source, producerKind,
//       subjectDiscriminator }. It exists so build.js can refuse a recipe whose bridges would compose ONE
//       relationship subject BEFORE PHASE A (RULING FJ-P7-1), so the collision costs neither a forge nor a
//       judge — rather than learning it from manifestEditor.add after the colliding bridge's whole run.
//       `source` is REQUIRED because lookupPlugin refuses a bridge
//       whose registered standardKey differs from the pairing's source (BR-009). subjectDiscriminator is
//       JS `undefined` when the plugin declares none, NEVER null — the caller compares it as a tuple term
//       and "declared nothing" must not equal "declared null". Touches no graph, spends nothing.
//
// ONE shared library so each of the Bridge Profile's choices is made once and observed red once. It holds NO
// per-run state: every index, census counter and decision list lives inside one run invocation. deps (§3.2):
// the reader/writer FACTORIES (the seam face passes the two bolt files; a suite passes graphDouble's), the
// discovery-built plugin REGISTRY (a suite passes a fixture registry), xLog (explicit wins, else
// process.global.xLog, else REFUSED — never a do-nothing logger), and the seam face's conflictDetector (the
// store-side sibling lookup, RULING 12:05 #1; a suite passes the same module with a fixture registry).
// judgeBudgetOverride is TEST-ONLY (proves the budget halt red; shippedConfig false — a sibling gate greps it
// absent from the seam face). Any other dep name is refused by name.
//
// The pipeline is orchestration-side end to end: taskListPlus + pipeRunner, callback error-first, every
// refusal a NAMED string; refuse.byName RETURNS an Error and each module stringifies at its callback boundary
// (RULING BF12); no async/await; no try/catch as control flow (the THREE sanctioned throw-to-value adapters:
// decisionBlock.js — canonicalText's throw and JSON.parse; bridgePluginContract.js — TextDecoder's fatal decode).
// A cheap refusal precedes a costly step.

const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();

const vocabularyLib = require(path.join(__dirname, '..', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', 'forge-framework', 'refuse'));
const sourceVerificationLib = require(path.join(__dirname, '..', 'forge-framework', 'sourceVerification'));
const contentAddress = require(path.join(__dirname, '..', 'content-address', 'content-address'))();
const BRIDGE_MAKER_LIB_DIR = path.join(__dirname, '..', '..', 'apps', 'graph-builder', 'apps', 'bridge-maker', 'lib');
const sourceWindowLib = require(path.join(BRIDGE_MAKER_LIB_DIR, 'sourceWindow'));
const debugJudgeLib = require(path.join(BRIDGE_MAKER_LIB_DIR, 'debugJudge'));

const bridgePluginContractLib = require('./bridgePluginContract');
const bridgeAllowanceRegistryLib = require('./bridgeAllowanceRegistry');
const pluginRegistryLib = require('./pluginRegistry');
const transformRegistryLib = require('./transformRegistry');
const predicateSourceLib = require('./predicateSource');
const classificationLib = require('./classification');
const subjectGroupingLib = require('./subjectGrouping');
const censusLib = require('./census');
const judgeComponentLib = require('./judgeComponent');
// ⟪spend ledger R1, 2026-10-21⟫ the spend ledger's record shapes and totals (pure; no clock — BG-DET)
const spendRecordLib = require(path.join(__dirname, '..', 'spend-ledger', 'spendRecord'));
const evidenceRendererLib = require('./evidenceRenderer');
const representationPolicyLib = require('./representationPolicy');
const confidenceBandTableLib = require('./confidenceBandTable');
const decisionBlockLib = require('./decisionBlock');
const candidateRetrievalMethodRegistryLib = require('./candidateRetrievalMethodRegistry');
const materialiserLib = require('./materialiser');
const sssomExporterLib = require('./sssomExporter');
const boundedRunnerLib = require('./boundedRunner');
const conflictDetectorLib = require('./conflictDetector');
const graphSeamRulesLib = require('./graphSeamRules');
// the ONE definition of a loaded-conservation summary (graphWriter.close builds its summary with it too)
const replayEngineLib = require(path.join(__dirname, '..', 'replay', 'replay-engine'))();
// (phase B6) the relationship types a block's harvest selects: exactly the writer's admitted set, sorted for a stable report
const HARVEST_EDGE_TYPE_LIST = Object.freeze(Object.keys(graphSeamRulesLib.PREDICATE_BY_EDGE_TYPE).sort());
const promptIdentifierScanLib = require('./promptIdentifierScan');
const judgeConfigRecordLib = require('./judgeConfigRecord');
const judgmentPartitionLib = require('./judgmentPartition');
const replayDigestComparisonLib = require('./replayDigestComparison');
const judgedBaseRecordLib = require('./judgedBaseRecord');

const { JUDGED_BASE_HEADER_NAME_LIST } = judgedBaseRecordLib;
const materialisationFanoutLib = require('./materialisationFanout');
const owningConstructDefinitionLib = require('./owningConstructDefinition');
const declaredTargetResolutionLib = require('./declaredTargetResolution');
const { judgeClientBoundToChoiceQuestionForm } = require('./judgeClientForChoiceQuestionForm');

const { RELATIONSHIP_PRODUCER_SUFFIX, SKOS_EDGE_TYPES, MAPPING_PROPERTIES } = vocabularyLib;
const {
	MATCH_BASIS_LIST,
	PRODUCER_KIND_LIST,
	RESOLUTION_LIST,
	PREDICATE_SOURCE_KIND_LIST,
	PREDICATE_ASSERTED_BY_LIST,
	LABEL_DISPOSITION_LIST,
	RUN_CONFIG_KEY_LIST,
	RUN_REPORT_RESULT_KEYS,
	WALK_ASSERTION_KEY_LIST,
	WALK_ASSERTION_FORBIDDEN_KEY_LIST,
	CHANNEL_REPORT_KEY_LIST,
	// ⟪ctdlHub P6⟫ the match fields read every DECLARABLE tuple field, termIri (declared identity's join) included
	DECLARABLE_TUPLE_FIELD_LIST: TUPLE_FIELD_LIST,
} = bridgePluginContractLib;

const DEP_NAME_LIST = Object.freeze(['graphReaderFactory', 'graphWriterFactory', 'pluginRegistry', 'xLog', 'conflictDetector', 'judgeBudgetOverride']);
// ⟪F-4, Build 3, 2026-11-30⟫ staleHitApprovalCountFor — the operator's approved stale-hit count for one bridge, from
// inferenceConfig.staleHitReaskApprovalCountByBridgeName (build.js resolves --approveStaleHitReask into it). Absent map or
// absent bridge -> { count: null } (nothing approved); anything else that is not a positive integer is refused by name.
const staleHitApprovalCountFor = ({ inferenceConfig, bridgeName }) => {
	const approvalCountByBridgeName = isPlainObject(inferenceConfig) ? inferenceConfig.staleHitReaskApprovalCountByBridgeName : undefined;
	if (approvalCountByBridgeName === undefined) {
		return { count: null };
	}
	if (!isPlainObject(approvalCountByBridgeName)) {
		return { error: refuse.byName({ moduleName, what: `inferenceConfig.staleHitReaskApprovalCountByBridgeName is ${JSON.stringify(approvalCountByBridgeName)}`, where: 'absent, or { <bridgeName>: <approved count> } as build.js resolves --approveStaleHitReask' }).message };
	}
	if (!Object.prototype.hasOwnProperty.call(approvalCountByBridgeName, bridgeName)) {
		return { count: null };
	}
	const approvedCount = approvalCountByBridgeName[bridgeName];
	if (!Number.isInteger(approvedCount) || approvedCount < 1) {
		return { error: refuse.byName({ moduleName, what: `the approved stale-hit count for bridge ${bridgeName} is ${JSON.stringify(approvedCount)}`, where: 'a positive integer: the exact count of stale hits the operator approves for re-asking' }).message };
	}
	return { count: approvedCount };
};

// countStaleHitKind — ⟪F-4, Build 3⟫ the two new kinds of judged unit are counted on judgeSpend only when one occurs
// (staleHitReasked, servedFromSupersession; staleHitApprovedCount is set by the pre-pass), so an ordinary run's report and
// every report pinned before this build are exactly what they were
const countStaleHitKind = ({ judgeSpend, countName }) => {
	judgeSpend[countName] = Object.prototype.hasOwnProperty.call(judgeSpend, countName) ? judgeSpend[countName] + 1 : 1;
};

// staleHitPriceFor — what re-asking the stale hits would cost, priced from what their rows cost to fill: { pricedUsd,
// unpricedCount } | { error }. A row with no filling spend (it predates the record) is counted, never priced at zero.
const staleHitPriceFor = ({ staleHitList, spendPricer }) => {
	if (!spendPricer || typeof spendPricer.usdFor !== 'function') {
		return { error: 'spendPricer is absent' };
	}
	let pricedUsd = 0;
	let unpricedCount = 0;
	for (let staleIndex = 0; staleIndex < staleHitList.length; staleIndex += 1) {
		const fillingSpendCallList = staleHitList[staleIndex].staleFillingSpendCallList;
		if (!Array.isArray(fillingSpendCallList)) {
			unpricedCount += 1;
			continue;
		}
		for (let callIndex = 0; callIndex < fillingSpendCallList.length; callIndex += 1) {
			const priced = spendPricer.usdFor(fillingSpendCallList[callIndex]);
			if (priced.error) {
				return { error: `promptHash ${staleHitList[staleIndex].promptHash}: ${priced.error}` };
			}
			pricedUsd += priced.usd;
		}
	}
	return { pricedUsd, unpricedCount };
};

const SEAM_SPEC_KEY_LIST = Object.freeze(['inGraph', 'bridge', 'source', 'hub', 'applyLabel', 'rebridge', 'decisionStore', 'judgmentCache', 'matchForensics', 'inferenceConfig', 'config']);
const PROPERTY_TIER = 'property';
// ⟪JOB 4, 2026-09-07⟫ the ceiling is DERIVED from its one home rather than restated. It used to be a
// literal here and a second literal in debugJudge.js; where you can derive, you do not assert.
const { JUDGE_CONCURRENCY } = require('./judgeConcurrency');
const MAX_JUDGMENT_COUNT_PER_RUN = 20000; // the DECLARED per-run ceiling (BR-069, BR-120); the budget guard halts by name
const MODE_MATERIALISE = 'materialise';
const MODE_REJUDGE = 'rejudge';
const RUN_KIND_NONE = 'none';

const isPlainObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
// ⟪zeroBacklog B2⟫ the declaration's rule for the target hub's own identifiers in its card prose. ABSENT means the hub declares none:
// the composer writes the key only for a hub that declares a rule (bridgeComposer.js), so a bridge to a hub that declares null carries none and its
// declarationDigest stays byte-identical; the renderer is told so explicitly, as null.
const renderedProseIdentifierRuleOf = (bridgeDeclaration) => (bridgeDeclaration.renderedProseIdentifierRule === undefined ? null : bridgeDeclaration.renderedProseIdentifierRule);
const isNonBlank = (value) => typeof value === 'string' && value.trim() !== '';
const sha256Hex = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const compareStrings = (leftValue, rightValue) => (leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0);
const canonicalJson = bridgePluginContractLib.canonicalJsonText;
const locatorTextFor = (oneAssertion) => `${oneAssertion.sourceLocator.channelKey}:${oneAssertion.sourceLocator.rowNumber !== undefined ? String(oneAssertion.sourceLocator.rowNumber).padStart(9, '0') : oneAssertion.sourceLocator.stableId}`;

// producer suffix sanity (BG-PRODUCER d): every PRODUCER_KIND_LIST entry has a NON-EMPTY suffix — asserted at
// framework construction, because build.js guards on the suffix's TRUTHINESS
const producerSuffixRefusal = () => {
	const bad = PRODUCER_KIND_LIST.find((oneKind) => typeof RELATIONSHIP_PRODUCER_SUFFIX[oneKind] !== 'string' || RELATIONSHIP_PRODUCER_SUFFIX[oneKind].length === 0);
	return bad === undefined ? null : refuse.byName({ moduleName, what: `PRODUCER_KIND '${bad}' has no NON-EMPTY suffix in vocabulary.RELATIONSHIP_PRODUCER_SUFFIX (got ${JSON.stringify(RELATIONSHIP_PRODUCER_SUFFIX[bad])})`, where: 'build.js guards on the suffix\'s truthiness; an empty suffix would silently fall through to the decisionBlock-inference branch (RULING BF18, REVIEW A1)' });
};

// =========================================================================================================
// CANDIDATE RETRIEVAL — the method rows live in candidateRetrievalMethodRegistry.js (lane C, 2026-10-01): the retrieved
// basis looks the DECLARED candidateRetrieval.method up there and never compares a method name, so a new method is a
// row there plus its gate, never a branch here. What stays here is the header value the block freezes.
// =========================================================================================================
const fieldNameTextOf = (candidate) => Object.keys(candidate).sort(compareStrings).join(', ');

// candidateRetrievalHeaderValueFor — the header's candidateRetrieval value (R-BR-7): the DECLARED object, canonicalised
// by its method row's field list; a basis that declares no retrieval freezes null. The contract already refuses an
// unknown or absent field; the field SET is compared again here so the row and the contract cannot drift apart silently.
const candidateRetrievalHeaderValueFor = (retrievalDeclaration) => {
	if (retrievalDeclaration === undefined) {
		return { headerValue: null };
	}
	const methodLookup = candidateRetrievalMethodRegistryLib.methodRowFor(retrievalDeclaration);
	if (methodLookup.error) {
		return { error: methodLookup.error };
	}
	const rowFieldNameText = methodLookup.methodRow.fieldNameList.slice().sort(compareStrings).join(', ');
	if (fieldNameTextOf(retrievalDeclaration) !== rowFieldNameText) {
		return { error: refuse.byName({ moduleName, what: `candidateRetrieval (method ${retrievalDeclaration.method}) declares { ${fieldNameTextOf(retrievalDeclaration)} } but its header row freezes { ${rowFieldNameText} }`, where: 'the method row\'s fieldNameList is the contract\'s field list, so the two cannot disagree; this is the guard that says so (R-BR-7)' }) };
	}
	return { headerValue: methodLookup.methodRow.fieldNameList.reduce((soFar, oneFieldName) => Object.assign(soFar, { [oneFieldName]: JSON.parse(canonicalJson(retrievalDeclaration[oneFieldName])) }), {}) };
};

// JUDGE_PICK_PREDICATE_BY_PREDICATE_RULE — for a judge-sourced pick, one row per predicate rule the contract accepts
// (JUDGE_PREDICATE_RULE_LIST; test-bgJudgePredicate (g) holds the two to the same rules). categoryTable-v1 maps the
// judge's CATEGORY through the declared predicateByCategory table; judgeSlot-v1 takes the predicate the judge named,
// which judgeComponent has already verified against the schema's pick values (phase B3b, 2026-09-28).
const JUDGE_PICK_PREDICATE_BY_PREDICATE_RULE = Object.freeze({
	'categoryTable-v1': ({ judged, bridgeDeclaration }) => {
		const predicate = bridgeDeclaration.predicateByCategory[judged.category];
		if (predicate === undefined) {
			return { error: refuse.byName({ moduleName, what: `the judge returned category '${judged.category}' and predicateByCategory names no predicate for it`, where: 'the declaration validator refuses a table that does not cover every judge category, so reaching this names a framework defect, not a declaration one' }) };
		}
		return { predicate };
	},
	'judgeSlot-v1': ({ judged }) => ({ predicate: judged.predicate }),
});

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	(deps = {}) => {
		if (!isPlainObject(deps)) {
			throw refuse.byName({ moduleName, what: `deps is ${deps === null ? 'null' : `a ${typeof deps}`}`, where: 'call the factory with { graphReaderFactory, graphWriterFactory, pluginRegistry, xLog?, conflictDetector? }' });
		}
		const unknownDepName = Object.keys(deps).find((oneName) => DEP_NAME_LIST.indexOf(oneName) === -1);
		if (unknownDepName !== undefined) {
			throw refuse.byName({ moduleName, what: `unknown dep '${unknownDepName}'`, where: `the factory accepts ${DEP_NAME_LIST.join(', ')}; a driver, a config, a store or a bolt URL is never a framework dep (SPEC §3.2)` });
		}
		if (typeof deps.graphReaderFactory !== 'function') {
			throw refuse.byName({ moduleName, what: 'graphReaderFactory is absent', where: 'the ONLY way any framework module reads the dependency graph (SPEC §3.2)' });
		}
		if (typeof deps.graphWriterFactory !== 'function') {
			throw refuse.byName({ moduleName, what: 'graphWriterFactory is absent', where: 'the ONLY door an edge goes through (SPEC §6)' });
		}
		if (!isPlainObject(deps.pluginRegistry) || !isPlainObject(deps.pluginRegistry.entryByBridgeName)) {
			throw refuse.byName({ moduleName, what: 'pluginRegistry is absent or not { entryByBridgeName }', where: 'the seam face builds it by discovery (pluginRegistry.buildRegistryFromDirectory); a suite passes a fixture registry' });
		}
		const xLog = deps.xLog !== undefined ? deps.xLog : process.global && process.global.xLog;
		if (!xLog || typeof xLog.status !== 'function' || typeof xLog.error !== 'function') {
			throw refuse.byName({ moduleName, what: 'xLog is available neither as a dep nor as process.global.xLog', where: 'pass { xLog } or bootstrap process.global; no do-nothing logger is manufactured' });
		}
		const conflictDetector = deps.conflictDetector === undefined ? conflictDetectorLib.detectSiblingConflicts : deps.conflictDetector;
		if (typeof conflictDetector !== 'function') {
			throw refuse.byName({ moduleName, what: 'conflictDetector is not a function', where: 'the seam face hosts the store-side sibling lookup (conflictDetector.detectSiblingConflicts)' });
		}
		let maxJudgmentCount = MAX_JUDGMENT_COUNT_PER_RUN;
		if (deps.judgeBudgetOverride !== undefined) {
			if (!Number.isInteger(deps.judgeBudgetOverride) || deps.judgeBudgetOverride < 1) {
				throw refuse.byName({ moduleName, what: 'judgeBudgetOverride must be a positive integer', where: 'TEST-ONLY dep; a suite lowers the ceiling to observe the budget halt red' });
			}
			maxJudgmentCount = deps.judgeBudgetOverride;
		}
		const suffixRefusal = producerSuffixRefusal();
		if (suffixRefusal) {
			throw suffixRefusal;
		}
		// ⟪ctdlHub P6⟫ the match-edge shape harvests exactly the writer's SKOS set, so moving the list into the shape registry moved nothing
		if (JSON.stringify(materialiserLib.EDGE_SHAPE_REGISTRY.skosMatchToHubCard.harvestEdgeTypeList) !== JSON.stringify(HARVEST_EDGE_TYPE_LIST)) {
			throw refuse.byName({ moduleName, what: `the match-edge shape harvests [${materialiserLib.EDGE_SHAPE_REGISTRY.skosMatchToHubCard.harvestEdgeTypeList.join(', ')}], not the writer's [${HARVEST_EDGE_TYPE_LIST.join(', ')}]`, where: 'materialiser EDGE_SHAPE_REGISTRY.skosMatchToHubCard.harvestEdgeTypeList equals graphSeamRules.PREDICATE_BY_EDGE_TYPE' });
		}
		const retrievalRefusal = candidateRetrievalMethodRegistryLib.registryViolation();
		if (retrievalRefusal) {
			throw retrievalRefusal;
		}
		const registry = deps.pluginRegistry;
		const { graphReaderFactory, graphWriterFactory } = deps;

		// -----------------------------------------------------------------
		// helpers over the declaration (pure)
		// -----------------------------------------------------------------
		const labelTableOf = (bridgeDeclaration) => predicateSourceLib.PREDICATE_SOURCE_KIND_REGISTRY[bridgeDeclaration.predicateSource.kind].provenanceOf(bridgeDeclaration.predicateSource);
		const walkChannelPropertyList = (bridgeDeclaration) => Array.from(new Set(bridgeDeclaration.sourceChannelList.filter((oneChannel) => oneChannel.sourceKind === 'forgedGraph').reduce((soFar, oneChannel) => soFar.concat(oneChannel.channelPropertyList), []))).sort();
		// A match FIELD is the field the two sides were matched ON. A derived mapping was matched on no field at
		// all — it was matched on MEANING — so subject_match_field is NULL and is OMITTED from the export
		// entirely (RULING §11.7 (d); Profile §4.5 never defines the slot for derived). object_match_field is
		// still emitted because the exporter derives object_source from its CURIE prefix, and it names the
		// mechanism honestly rather than borrowing a key that was never consulted.
		const SEMANTIC_MATCH_FIELD_NAME = 'semanticSimilarity';
		const subjectMatchFieldFor = (bridgeDeclaration) => {
			if (bridgeDeclaration.tupleFieldColumnMap === undefined) {
				return null;
			}
			const prefix = bridgeDeclaration.sourceCuriePrefix.prefix;
			return TUPLE_FIELD_LIST.filter((oneField) => bridgeDeclaration.tupleFieldColumnMap[oneField] !== undefined)
				.map((oneField) => `${prefix}:${bridgeDeclaration.tupleFieldColumnMap[oneField].column}`)
				.join('|');
		};
		const OBJECT_MATCH_FIELD_HUB_PREFIX = 'EDUcoreHub'; // the hub's CURIE prefix for object_match_field (Profile §4.5); the hub NAME rides in object_source
		const objectMatchFieldFor = (bridgeDeclaration) => (bridgeDeclaration.tupleFieldColumnMap === undefined ? `${OBJECT_MATCH_FIELD_HUB_PREFIX}:${SEMANTIC_MATCH_FIELD_NAME}` : TUPLE_FIELD_LIST.filter((oneField) => bridgeDeclaration.tupleFieldColumnMap[oneField] !== undefined).map((oneField) => `${OBJECT_MATCH_FIELD_HUB_PREFIX}:${oneField}`).join('|'));
		const isSentinelRawValue = ({ channel, rawValue }) => channel.absentTargetSentinelList.indexOf(rawValue === undefined || rawValue === null ? '' : String(rawValue)) !== -1;

		// -----------------------------------------------------------------
		// run — the seam (§5): ONE taskListPlus, ONE pipeRunner, callback error-first
		// -----------------------------------------------------------------
		const run = (spec, callback) => {
			if (typeof callback !== 'function') {
				throw refuse.byName({ moduleName, what: 'run: callback is not a function', where: 'run(spec, callback) is arity 2' });
			}
			const refuseRun = (what, where) => callback(refuse.byName({ moduleName, what, where }).message);
			if (!isPlainObject(spec)) {
				refuseRun(`run: spec is ${spec === null ? 'null' : `a ${typeof spec}`}`, 'run({ inGraph, bridge, source, hub, applyLabel, rebridge, decisionStore, judgmentCache, matchForensics, inferenceConfig, config }, callback)');
				return;
			}
			const { inGraph, bridge, applyLabel } = spec;
			// the stub's own three, kept verbatim (SPEC §5.0)
			if (!inGraph) {
				callback(`${moduleName}: inGraph is not given. It is the materialized dependency GraphHandle the bridge writes into; there is no default.`);
				return;
			}
			if (typeof bridge !== 'string' || bridge.trim() === '') {
				callback(`${moduleName}: bridge is ${bridge === undefined ? 'not named' : JSON.stringify(bridge)}. It is the name that resolves the bridge implementation; there is no default.`);
				return;
			}
			if (typeof applyLabel !== 'string' || applyLabel.trim() === '') {
				callback(`${moduleName}: applyLabel is ${applyLabel === undefined ? 'not given' : JSON.stringify(applyLabel)}. It is the label harvest selects the written edges by; there is no default.`);
				return;
			}
			const unknownSpecKey = Object.keys(spec).find((oneName) => SEAM_SPEC_KEY_LIST.indexOf(oneName) === -1);
			if (unknownSpecKey !== undefined) {
				refuseRun(`run: spec carries unknown key '${unknownSpecKey}'`, `build.js Phase C passes exactly ${SEAM_SPEC_KEY_LIST.join(', ')}`);
				return;
			}
			// an unregistered bridge is refused FIRST, listing the registered names (SPEC §5.0, BG-REG b)
			if (registry.entryByBridgeName[bridge] === undefined) {
				const looked = pluginRegistryLib.lookupPlugin({ registry, bridgeName: bridge, standardKey: spec.source });
				callback(`${moduleName}: ${looked.error.message}`);
				return;
			}
			if (!isNonBlank(spec.source)) {
				refuseRun('run: spec.source is absent', 'the recipe pairing\'s source token selects the plugin standardKey');
				return;
			}
			const looked = pluginRegistryLib.lookupPlugin({ registry, bridgeName: bridge, standardKey: spec.source });
			if (looked.error) {
				callback(`${moduleName}: ${looked.error.message}`);
				return;
			}
			const pluginEntry = looked.entry;
			const bridgeDeclaration = pluginEntry.bridgeDeclaration;
			const bridgeHooks = pluginEntry.bridgeHooks;
			if (!isNonBlank(spec.hub)) {
				refuseRun('run: spec.hub is absent', 'a mapping plugin without a hub is a category error (BR-017 mirror); the recipe pairing names its hub');
				return;
			}
			// ⟪ctdlHub P5⟫ a plugin maps toward ONE declared hub (its bridgeTarget export); the recipe pairing must name that hub
			if (pluginEntry.targetHub !== spec.hub) {
				refuseRun(`run: plugin '${bridge}' targets hub '${pluginEntry.targetHub}' but the recipe pairs it with hub '${spec.hub}'`, 'bridgeTarget.targetHub is the hub this plugin maps toward; a graph may hold several hubs and a bridge reads exactly its own');
				return;
			}
			if (!isPlainObject(spec.config)) {
				refuseRun('run: spec.config is absent', 'build.js composes config { limit, offset, sourceStandard, sourceStandardName, sourceVersion, hubVersion, pairWith, pairWithVersion, familyStandards }');
				return;
			}
			const unknownConfigKey = Object.keys(spec.config).find((oneName) => RUN_CONFIG_KEY_LIST.indexOf(oneName) === -1);
			if (unknownConfigKey !== undefined) {
				refuseRun(`run: spec.config carries key '${unknownConfigKey}', outside RUN_CONFIG_KEY_LIST (${RUN_CONFIG_KEY_LIST.join(', ')})`, 'the recipe\'s bridges[].params channel is CLOSED — nothing a recipe param says reaches the framework (RULING BF11, A6)');
				return;
			}
			// ⟪odite DR⟫ the pairing kind: the plugin and the recipe agree, and a citation is matchBasis 'declared' (so it reaches only
			// the declaredTargetIndex pool: never the judge, a hub-card pool or a term-card pool, which matchBasis selects below)
			const pairingKindFault = bridgePluginContractLib.pairingKindRunRefusal({ bridgeDeclaration, runConfig: spec.config });
			if (pairingKindFault) {
				refuseRun(`run: ${pairingKindFault}`, 'a citation pairing is composed from pairByCitationToken and named in the recipe by citations[]; a hub pairing by hubs[] (DEVLOG-DR.md)');
				return;
			}
			// ⟪Build 22 part 2, D18⟫ the base blocks this run stands on: one pair of refIds or none, refused when half given
			const runJudgedBase = judgedBaseRecordLib.judgedBaseFor({ runConfig: spec.config });
			if (runJudgedBase.error) {
				refuseRun(runJudgedBase.error, 'build.js hands sourceBaseBlockRefId and hubBaseBlockRefId from baseBlockRefIdByToken, together');
				return;
			}
			const { sourceStandardName, sourceVersion, hubVersion, hubStandardName } = spec.config;
			const missingVersion = [
				['sourceStandardName', sourceStandardName],
				['sourceVersion', sourceVersion],
				['hubVersion', hubVersion],
				// ⟪ctdlHub P5⟫ the hub the reader is scoped to; build.js composes it from the hub bundle's declared standardName
				['hubStandardName', hubStandardName],
			].find(([, oneValue]) => !isNonBlank(oneValue === undefined || oneValue === null ? '' : String(oneValue)));
			if (missingVersion !== undefined) {
				refuseRun(`run: config.${missingVersion[0]} is absent or blank`, 'a block that cannot name both versions has no address (BR-056, Profile §4.7) — refused here, before the spend');
				return;
			}
			if (typeof spec.rebridge !== 'boolean') {
				refuseRun(`run: rebridge is ${JSON.stringify(spec.rebridge)}, not a boolean`, 'build.js passes rebridge true iff the pair is in the --rebridge scope; "I did not say" is not a mode');
				return;
			}
			if (!spec.decisionStore || typeof spec.decisionStore.getDecisionBlock !== 'function' || typeof spec.decisionStore.saveDecisionBlock !== 'function') {
				refuseRun('run: decisionStore is absent', 'the framework opens NO store of its own; build.js hands the decision store in (BR-021 converse)');
				return;
			}
			if (spec.rebridge && (!spec.judgmentCache || typeof spec.judgmentCache.getJudgment !== 'function')) {
				refuseRun('run: judgmentCache is absent on a re-judge', 'rebridge: true needs decisionStore, judgmentCache and matchForensics (SPEC §3.2)');
				return;
			}
			if (spec.rebridge && (!spec.matchForensics || typeof spec.matchForensics.appendRecord !== 'function')) {
				refuseRun('run: matchForensics is absent on a re-judge', 'rebridge: true needs decisionStore, judgmentCache and matchForensics (SPEC §3.2)');
				return;
			}
			if (spec.rebridge && !isPlainObject(spec.inferenceConfig)) {
				refuseRun('run: inferenceConfig is absent on a re-judge', 'build.js resolveInferenceConfig hands { llmClient } (the real client or the debug judge)');
				return;
			}
			const limitResolution = sourceWindowLib.parsePositiveInteger({ value: spec.config.limit, name: 'limit', minimum: 1 });
			if (limitResolution.error) {
				callback(`${moduleName}: ${limitResolution.error}`);
				return;
			}
			const offsetResolution = sourceWindowLib.parsePositiveInteger({ value: spec.config.offset, name: 'offset', minimum: 0 });
			if (offsetResolution.error) {
				callback(`${moduleName}: ${offsetResolution.error}`);
				return;
			}
			if (bridgeDeclaration.standardKey !== spec.source) {
				refuseRun(`run: plugin '${bridge}' declares standardKey '${bridgeDeclaration.standardKey}' but spec.source is '${spec.source}'`, 'BR-009');
				return;
			}

			// identity of this run
			const sourceToken = spec.source;
			const hubToken = spec.hub;
			// ⟪campaign P3, W-B-13 bridge half (P2-deferred)⟫ the pair-scoped label comes from its declared grammar
			// (graph-contract pairScopedLabelFor; the finish strips it by the same pattern). The prefix the build passes must BE the
			// declared one: a second spelling would mint labels the strip finisher's pattern does not match.
			if (applyLabel !== vocabularyLib.BRIDGE_PAIR_LABEL_PREFIX) {
				refuseRun(`run: applyLabel '${applyLabel}' is not the declared bridge pair label prefix '${vocabularyLib.BRIDGE_PAIR_LABEL_PREFIX}'`, 'graph-contract BRIDGE_PAIR_LABEL_PREFIX (W-B-13)');
				return;
			}
			const pairScopedLabel = vocabularyLib.pairScopedLabelFor({ sourceToken, hubToken });
			const pairKeyPrefix = `${hubToken}@${hubVersion}::${sourceToken}@${sourceVersion}`;
			const pairKey = `${pairKeyPrefix}::${bridgeDeclaration.bridgeName}::${bridgeDeclaration.producerKind}`;
			const mode = spec.rebridge ? MODE_REJUDGE : MODE_MATERIALISE;
			const providerJudgeClient = spec.rebridge && spec.inferenceConfig && spec.inferenceConfig.llmClient ? spec.inferenceConfig.llmClient : null;
			// the rendering variant comes from VARIANT_BY_BASIS_AND_PREDICATE_RULE (and, for a variant with more than one split-question
			// form, the bridge's declared choiceQuestionFormName), which registration has already checked, so the pair always has a row here
			const judgePromptVariant = bridgePluginContractLib.judgePromptVariantFor({ bridgeDeclaration }).judgePromptVariant;
			// ⟪lane JEVQ, ruling COPPER_RIVER⟫ THE JUDGE, BOUND TO THIS BRIDGE'S SPLIT-QUESTION FORM. The form is per bridge, and a
			// judge's identity may be per form (JUDGE_PROVIDER_SHAPE.modelForChoiceQuestionForm), so the provider is asked once,
			// here, and every judgment of this bridge travels under that answer: the cache key, the frozen record's judgeModel, the
			// header's judgeKind and the edge's judge name all read judgeClient.model below. rerank is handed the form by name with
			// every question; nothing guesses it from the question's shape.
			const boundJudge = judgeClientBoundToChoiceQuestionForm({ judgeClient: providerJudgeClient, choiceQuestionFormName: evidenceRendererLib.JUDGE_PROMPT_VARIANT_REGISTRY[judgePromptVariant].choiceQuestionFormName });
			if (boundJudge.error) {
				callback(refuse.byName({ moduleName, what: `bridge ${bridgeDeclaration.bridgeName}: ${boundJudge.error}`, where: 'the judge names an identity for every split-question form it is asked (JUDGE_PROVIDER_SHAPE.modelForChoiceQuestionForm)' }).message);
				return;
			}
			const judgeClient = boundJudge.judgeClient;
			// blockRecordsJudgeConfig (SPEC §9 A12): the judge's configuration in the header and each rationale in its record
			// (judgeConfigRecord.js). Absent, both are omitted and the block text is what it was.
			const recordsJudgeConfig = bridgeDeclaration.blockRecordsJudgeConfig === true;
			// the configuration the header will state, taken once, and its digest: the judgment cache folds the digest
			// into its key so a cached judgment is served only under the configuration the header states (phase B3b,
			// 2026-09-28). null when the plugin does not opt in, which keeps every cache key exactly what it was.
			// ⟪R4⟫ the hub's noun for the judge's tool text, carried in bridgeTarget (pluginRegistry entry.judgeWording)
			// ⟪odite DR, gate 4 2026-12-01⟫ judgeWording is null ONLY for a citation pairing (validateBridgeTarget), and the run admits a
			// citation ONLY as matchBasis 'declared' (pairingKindRunRefusal above): that path renders no question and builds no judge config
			// header, so the noun is never read there. Every hub pairing carries its hub's words, as before.
			const toolCandidateNoun = pluginEntry.judgeWording === null ? null : pluginEntry.judgeWording.toolCandidateNoun;
			const runJudgeConfigHeader = recordsJudgeConfig && judgeClient !== null ? judgeConfigRecordLib.judgeConfigHeaderFor({ judgeClient, predicateRule: bridgeDeclaration.predicateSource.predicateRule, toolCandidateNoun }) : null;
			const judgeConfigCacheDigest = runJudgeConfigHeader === null ? null : sha256Hex(canonicalJson(runJudgeConfigHeader));
			const debugMark = spec.rebridge ? debugJudgeLib.debugMarkFromLlmClient({ inferenceConfig: spec.inferenceConfig }) : undefined;
			// ⟪2026-09-10⟫ ONE DOOR: sourceSelectionMarkFor answers for whichever selector was asked for — the
			// debug window or the named subject set — and refuses the combination inside the pure module. The
			// generation, the judgment-cache key and the frozen block's sourceWindow header all take this one value,
			// so a third selector added later cannot be wired into one of them and forgotten in another.
			const windowMark = sourceWindowLib.sourceSelectionMarkFor({ limit: spec.config.limit, offset: spec.config.offset, subjectStableIdList: spec.config.subjectStableIdList });
			const declarationDigest = sha256Hex(pluginEntry.declarationCanonicalText);
			const labelTableDigest = sha256Hex(canonicalJson(labelTableOf(bridgeDeclaration)));
			const subjectMatchField = subjectMatchFieldFor(bridgeDeclaration);
			const objectMatchField = objectMatchFieldFor(bridgeDeclaration);
			// THE ACQUISITION ROW — resolved ONCE per run and consulted everywhere below. Nothing in this file
			// tests the basis NAME; every behaviour that differs between a documentary basis and a retrieved one
			// reads a member of this row (RULING §11.9/§11.11, approved SABLE_RIVER 2026-08-17; BG-NOSUB (h)
			// proves the orchestrator carries no basis-name comparison).
			const acquisitionRow = bridgePluginContractLib.SOURCE_ACQUISITION_REGISTRY[bridgeDeclaration.matchBasis];
			if (acquisitionRow === undefined) {
				callback(refuse.byName({ moduleName, what: `matchBasis '${bridgeDeclaration.matchBasis}' names no SOURCE_ACQUISITION_REGISTRY row`, where: 'the row declares how a basis acquires subjects and pools; a basis without one cannot be run' }).message);
				return;
			}
			const runRendererVersion = evidenceRendererLib.JUDGE_PROMPT_VARIANT_REGISTRY[judgePromptVariant].rendererVersion;
			// WHICH subject-node properties become rendered material is a member of the VARIANT row, not a constant
			// in this file: the crosswalk variant names its seven by name (byte-frozen), the derived variant takes
			// the plugin's declared renderingAllowList.subject. A constant here would silently overrule a declared
			// allow-list, which is the bias audit failing in the quiet direction (RULING §11.1/§11.4).
			const subjectMaterialNameList = evidenceRendererLib.JUDGE_PROMPT_VARIANT_REGISTRY[judgePromptVariant].subjectMaterialNameListFor({ bridgeDeclaration });
			// W-B-11: the generation names the declaration that judged (its digest), not only a pluginVersion nobody bumps
			const baseGeneration = decisionBlockLib.generationFor({ bridgeName: bridgeDeclaration.bridgeName, pluginVersion: bridgeDeclaration.pluginVersion, declarationDigest, rendererVersion: runRendererVersion });
			const generation = debugJudgeLib.generationWithDebugMark(sourceWindowLib.generationWithWindowMark(baseGeneration, windowMark), debugMark);
			const runPrefix = `[bridge ${bridgeDeclaration.bridgeName} ${sourceToken}→${hubToken}]`;
			const report = { refusalList: [], conflictCount: 0, conflictList: [], judgeSpend: { asked: 0, servedFromCache: 0, abstained: 0, rationaleReaskCount: 0, ...spendRecordLib.JUDGE_SPEND_TOTAL_SEED }, blindingDeclarationEcho: bridgeDeclaration.blindingDeclaration.slice(), consistencyReport: [], subjectNodeReport: null, labelTableDigest, discardedPredicateKeyCount: 0, owningConstructDefinitionCoverage: null, note: '' };
			const say = (text) => xLog.status(`${runPrefix} ${text}`);
			say(`mode ${mode}; pairKey ${pairKey}; pair-scoped label ${pairScopedLabel}; blindingDeclaration [${bridgeDeclaration.blindingDeclaration.join(', ')}]`);

			// PICK_PREDICATE_RESOLVER_BY_SOURCE_KIND — one row per predicateSource kind (RULING §11.7 (a)). The
			// three documentary kinds share the source-row resolver they have always used; 'judge' reads the
			// declared table. Adding a future predicate source is a row here, not an edit inside STEP 7.
			const sourceRowPickPredicate = ({ judged, oneTask, orderedAssertionList }) => {
				const pickedCard = oneTask.pool.find((oneCard) => oneCard.stableId === judged.chosenCardStableId);
				const namingAssertion = orderedAssertionList.find((oneAssertion) => oneAssertion.targetKeyList.indexOf(pickedCard.canonicalKey) !== -1 || Object.keys(oneTask.baseRecord.suppliedTupleByTarget).some((oneRawKey) => oneTask.baseRecord.suppliedTupleByTarget[oneRawKey].canonicalKey === pickedCard.canonicalKey && oneAssertion.targetKeyList.indexOf(oneRawKey) !== -1)) || oneTask.groupAssertionList[0];
				const labelRow = namingAssertion.labelRow;
				return { predicate: labelRow.disposition === 'tentative' ? labelRow.predicateIfPicked : labelRow.predicate, predicateAssertedBy: labelRow.predicateAssertedBy, sourceLabel: labelRow.sourceLabel };
			};
			const PICK_PREDICATE_RESOLVER_BY_SOURCE_KIND = Object.freeze({
				column: sourceRowPickPredicate,
				labelTable: sourceRowPickPredicate,
				channelAssertion: sourceRowPickPredicate,
				// judge: where the relation comes from is the declared predicate rule's row (JUDGE_PICK_PREDICATE_BY_PREDICATE_RULE)
				judge: ({ judged }) => {
					const resolvedPredicate = JUDGE_PICK_PREDICATE_BY_PREDICATE_RULE[bridgeDeclaration.predicateSource.predicateRule]({ judged, bridgeDeclaration });
					if (resolvedPredicate.error) {
						return { error: resolvedPredicate.error };
					}
					return { predicate: resolvedPredicate.predicate, predicateAssertedBy: bridgePluginContractLib.PREDICATE_ASSERTED_BY_BY_SOURCE_KIND.judge, sourceLabel: null };
				},
			});

			const undiscriminatedRunReportFor = ({ decisionBlockHash, blocksDecisionBlock, edgesWritten, counts, sssomExportPath, note }) => ({
				inGraph,
				bridge,
				applyLabel,
				producer: bridgeDeclaration.producerKind, // ALWAYS explicit (RULING A1)
				decisionBlock: decisionBlockHash === null ? null : { decisionBlockHash, pairKey },
				blocks: [{ applyLabel: pairScopedLabel, firstStandard: hubToken, secondStandard: sourceToken, producer: bridgeDeclaration.producerKind, decisionBlock: blocksDecisionBlock }],
				edgesWritten,
				counts,
				generation,
				rendererVersion: runRendererVersion,
				mode,
				sssomExportPath,
				note,
			});

			// THE OPT-IN SUBJECT DISCRIMINATOR (Phase 7), ATTACHED IN A SEPARATE STATEMENT ON PURPOSE.
			// The object literal above is the verbatim `find` text of three BG-PRODUCER mutation twins and,
			// on its `producer:` line alone, of BG-REG (f)'s. moduleDouble.assertMutationApplies is EAGER and
			// THROWS when its find-text no longer matches, so a key added inside that literal would not make
			// those twins fail loudly — it would make them fail to construct, and a twin that cannot run is a
			// gate that has stopped watching. Hence: compose the literal untouched, then add the key here.
			//
			// UNDECLARED IS JS `undefined`, NEVER `null`, and the key is not added at all — the report a
			// plugin without a discriminator produces is the object it produced before this phase, key for
			// key. `subjectDiscriminator` is declared in RUN_REPORT_OPTIONAL_RESULT_KEYS, NOT in
			// RUN_REPORT_RESULT_KEYS: BG-NOSUB (i) pins `COMPONENT_SHAPES.bridgeMaker.run.resultKeys.length === 15`,
			// and BG-REG (f) checks CONTAINMENT of that list rather than exact key-set equality (measured, Phase 7
			// entry), so the optional key on the runtime report is admitted.
			const runReportFor = (oneReportArgumentSet) => {
				const undiscriminatedRunReport = undiscriminatedRunReportFor(oneReportArgumentSet);
				// ⟪JOB 5b⟫ ADDED HERE AND NOT IN THE LITERAL ABOVE, for the reason the note above states:
				// that literal is the verbatim find-text of three BG-PRODUCER twins and BG-REG (f), and
				// moduleDouble.assertMutationApplies is EAGER — a key added inside it would not make those
				// twins fail loudly, it would make them fail to CONSTRUCT, which is a gate that has quietly
				// stopped watching. ON EACH BLOCK ENTRY TOO, because build.js harvests PER EMITTED BLOCK and
				// reads the expectation there. The declared RUN_REPORT_RESULT_KEYS list is 15 (W-B-10, 2026-10-06):
				// these two are DECLARED there and composed here, not in the literal, for the find-text reason above.
				// (phase B6) harvestEdgeTypeList rides beside the summary, added here for the same reason: the relationship
				// types this run's writer admits, read from the writer's own closed set (graphSeamRules.PREDICATE_BY_EDGE_TYPE,
				// the §6 refusal). build.js harvests by it, so the harvest takes what the door can write and never a base
				// edge whose two endpoints both carry the pair label, which fan-out makes common (Field -HAS_CHILD-> Field).
				// ⟪ctdlHub P6⟫ the types THIS basis's edge shape writes (materialiser EDGE_SHAPE_REGISTRY): the SKOS match types for a
				// match-edge basis (exactly HARVEST_EDGE_TYPE_LIST, asserted at construction), DECLARED_CORRESPONDENCE for a declared one
				const runHarvestEdgeTypeList = materialiserLib.EDGE_SHAPE_REGISTRY[acquisitionRow.edgeShapeKind].harvestEdgeTypeList;
				const conservationBearingRunReport = {
					...undiscriminatedRunReport,
					loadedConservationSummary: oneReportArgumentSet.loadedConservationSummary,
					harvestEdgeTypeList: runHarvestEdgeTypeList,
					blocks: undiscriminatedRunReport.blocks.map((oneBlock) => ({ ...oneBlock, loadedConservationSummary: oneReportArgumentSet.loadedConservationSummary, harvestEdgeTypeList: runHarvestEdgeTypeList })),
				};
				if (bridgeDeclaration.subjectDiscriminator === undefined) {
					return conservationBearingRunReport;
				}
				return {
					...conservationBearingRunReport,
					subjectDiscriminator: bridgeDeclaration.subjectDiscriminator,
					// ON EACH BLOCK ENTRY TOO, because build.js composes a subject PER EMITTED BLOCK and reads
					// `oneBlock.subjectDiscriminator` there. Measured at Phase 7 entry: no suite anywhere pins the
					// key SET of a blocks[] entry, so a key added here turns nothing red for the wrong reason.
					blocks: conservationBearingRunReport.blocks.map((oneBlock) => ({ ...oneBlock, subjectDiscriminator: bridgeDeclaration.subjectDiscriminator })),
				};
			};

			// -----------------------------------------------------------------
			// channel digests + verification (shared by both modes): every document channel verified against
			// SHA256SUMS before a byte is read; digest = sha256 of the verified bytes; a forgedGraph channel is
			// digested later from the subject nodes' channel properties
			// -----------------------------------------------------------------
			const verifyDocumentChannels = (verifyCallback) => {
				const channelList = bridgeDeclaration.sourceChannelList.filter((oneChannel) => oneChannel.sourceKind === 'document');
				const sourceChannelDigestByKey = {};
				const sourceChannelPathByKey = {};
				let channelIndex = 0;
				const nextChannel = () => {
					if (channelIndex >= channelList.length) {
						verifyCallback('', { sourceChannelDigestByKey, sourceChannelPathByKey });
						return;
					}
					const oneChannel = channelList[channelIndex];
					channelIndex += 1;
					const resolution = pluginEntry.channelResolutionByKey[oneChannel.channelKey];
					sourceVerificationLib.verifySnapshotChecksums({ snapshotDirPath: resolution.snapshotDirPath, relativePathList: [resolution.relativePathFromSnapshotDir] }, (verifyError) => {
						if (verifyError) {
							verifyCallback(`${moduleName}: channel '${oneChannel.channelKey}': ${verifyError}`);
							return;
						}
						const bytes = fs.readFileSync(resolution.filePath);
						const decoded = bridgePluginContractLib.decodeBytes({ bytes, encoding: oneChannel.encoding, channelKey: oneChannel.channelKey });
						if (decoded.error) {
							verifyCallback(refuse.byName({ moduleName, what: decoded.error, where: 'a declared encoding the bytes fail to decode is refused (BG-INPUT f)' }).message);
							return;
						}
						sourceChannelDigestByKey[oneChannel.channelKey] = crypto.createHash('sha256').update(bytes).digest('hex');
						sourceChannelPathByKey[oneChannel.channelKey] = resolution.filePath;
						nextChannel();
					});
				};
				nextChannel();
			};

			// -----------------------------------------------------------------
			// the judged inputs read from the bridge's own files (shared by both modes; F-45, F-17a): the evaluation scope
			// file, the hub's remodel table and the judgment partition file. The judge path reads them to judge; replay reads
			// them to show the frozen block was judged over the bytes on disk now. One reader each, so the digest replay
			// recomputes is the digest the freeze recorded, by construction.
			// -----------------------------------------------------------------
			// readScopeFile → { scopeFilePath, scopeStableIdList, scopeDigest } | { error }; all three null when the bridge
			// declares no scope file (a documentary basis has no subjectSource; a derived one may declare a null path)
			const readScopeFile = () => {
				const subjectSource = bridgeDeclaration.subjectSource;
				if (subjectSource === undefined || subjectSource.scopeStableIdListPath === null) {
					return { scopeFilePath: null, scopeStableIdList: null, scopeDigest: null };
				}
				// RESOLVED RELATIVE TO THE PLUGIN'S OWN FORGE BUNDLE when the declared path is relative,
				// exactly as remodelTableRef is (STEP 5b). A committed declaration must not carry an
				// absolute path: the evaluation scope travels WITH the plugin, and a machine-specific
				// string in a content-addressed declaration would make the block id machine-specific too.
				// An absolute path is still honoured, for a scope that genuinely lives outside the bundle.
				if (typeof registry.forgesDirPath !== 'string') {
					return { error: refuse.byName({ moduleName, what: `plugin declares scopeStableIdListPath '${subjectSource.scopeStableIdListPath}' but the registry names no forgesDirPath`, where: 'a relative scope path is resolved under the registry\'s forges directory, beside the plugin that declares it' }).message };
				}
				const scopeFilePath = path.isAbsolute(subjectSource.scopeStableIdListPath) ? subjectSource.scopeStableIdListPath : path.join(registry.forgesDirPath, bridgeDeclaration.standardKey, subjectSource.scopeStableIdListPath);
				if (!fs.existsSync(scopeFilePath)) {
					return { error: refuse.byName({ moduleName, what: `subjectSource.scopeStableIdListPath names no file at ${scopeFilePath}`, where: 'the evaluation scope is DATA on disk; declared-but-broken refuses every build (FF §5.4)' }).message };
				}
				const scopeBytes = fs.readFileSync(scopeFilePath);
				const parsedScope = decisionBlockLib.parseJsonText(scopeBytes.toString('utf8'));
				if (parsedScope.error || !Array.isArray(parsedScope.value) || parsedScope.value.length === 0 || parsedScope.value.some((oneId) => typeof oneId !== 'string' || oneId === '')) {
					return { error: refuse.byName({ moduleName, what: `the scope list at ${scopeFilePath} is not a non-empty JSON array of stableId strings (${parsedScope.error || 'wrong shape'})`, where: 'the evaluation scope is an explicit list, never a filter expression' }).message };
				}
				return { scopeFilePath, scopeStableIdList: parsedScope.value, scopeDigest: sha256Hex(canonicalJson(parsedScope.value.slice().sort(compareStrings))) };
			};
			// readRemodelTableBytes → { tablePath, tableBytes, remodelTableDigest } | { error }; all three null when the bridge
			// declares no remodel table. Parsing and the hubName@hubVersion entry check stay in STEP 5b, which needs the hub's
			// name from the cards; the digest is over the bytes and needs nothing else.
			const readRemodelTableBytes = () => {
				if (bridgeDeclaration.remodelTableRef === null) {
					return { tablePath: null, tableBytes: null, remodelTableDigest: null };
				}
				if (typeof registry.forgesDirPath !== 'string') {
					return { error: refuse.byName({ moduleName, what: `plugin declares remodelTableRef '${bridgeDeclaration.remodelTableRef}' but the registry names no forgesDirPath`, where: 'the hub bundle is resolved under the registry\'s forges directory' }).message };
				}
				const tablePath = path.join(registry.forgesDirPath, hubToken, 'bridgeData', `${bridgeDeclaration.remodelTableRef}.json`);
				if (!fs.existsSync(tablePath)) {
					return { error: refuse.byName({ moduleName, what: `remodelTableRef '${bridgeDeclaration.remodelTableRef}' names no table at ${tablePath}`, where: 'the property-side remodel table is HUB-OWNED data under forges/<hub>/bridgeData/ (RULING P11)' }).message };
				}
				const tableBytes = fs.readFileSync(tablePath);
				return { tablePath, tableBytes, remodelTableDigest: crypto.createHash('sha256').update(tableBytes).digest('hex') };
			};
			// readPartitionLabels → { partitionFilePath, labelByObjectName } | { error }; both null when the bridge
			// declares no partition. The reader refuses bytes whose sha256 differs from the one the declaration states, and
			// the declaration is inside the frozen declarationDigest: that pair is what pins a frozen block to the file.
			const readPartitionLabels = () => {
				const partitionDeclaration = bridgeDeclaration.judgmentPartition;
				if (partitionDeclaration === undefined) {
					return { partitionFilePath: null, labelByObjectName: null };
				}
				const partitionFilePath = judgmentPartitionLib.partitionFilePathFor({ filePath: partitionDeclaration.filePath, forgesDirPath: registry.forgesDirPath, standardKey: bridgeDeclaration.standardKey });
				const partitionFile = judgmentPartitionLib.JUDGMENT_PARTITION_KIND_REGISTRY[partitionDeclaration.kind].readLabelByObjectName({ partitionDeclaration, filePath: partitionFilePath });
				if (partitionFile.error) {
					return { error: partitionFile.error.message };
				}
				return { partitionFilePath, labelByObjectName: partitionFile.labelByObjectName };
			};

			// =================================================================
			// MATERIALISE (rebridge: false)
			// =================================================================
			const materialiseMode = () => {
				spec.decisionStore.getDecisionBlock({ pairKey }, (getError, stored) => {
					if (getError) {
						callback(`${moduleName}: decisionStore.getDecisionBlock: ${getError}`);
						return;
					}
					if (!stored || stored.frozenText === null || stored.frozenText === undefined) {
						const note = `no frozen decision block for ${pairKey}; zero edges; nothing judged`;
						say(note);
						// ⟪lane REFORGE, forgeClean R3⟫ nothing was written, and the summary SAYS so: the harvest compares the pair-scoped
						// selection against the empty set (an invented edge still refuses) instead of refusing an absent expectation
						callback('', runReportFor({ decisionBlockHash: null, blocksDecisionBlock: null, edgesWritten: 0, counts: null, sssomExportPath: null, note, loadedConservationSummary: replayEngineLib.conservationSummaryFor({ nodes: [], edges: [] }) }));
						return;
					}
					const parsed = decisionBlockLib.parseFrozenText(stored.frozenText);
					if (parsed.error) {
						callback(`${moduleName}: ${parsed.error.message}`);
						return;
					}
					const block = parsed.block;
					const recomputedId = decisionBlockLib.blockIdFor({ frozenText: stored.frozenText });
					if (recomputedId !== stored.decisionBlockHash) {
						refuseRun(`the stored block for ${pairKey} hashes to ${recomputedId}, not its address ${stored.decisionBlockHash}`, 'content-address verification on read');
						return;
					}
					const taskList = new taskListPlus();
					taskList.push((args, next) => {
						verifyDocumentChannels((verifyError, verified) => (verifyError ? next(verifyError) : next('', { ...args, ...verified })));
					});
					taskList.push((args, next) => {
						// RE-READ the judged inputs (F-45, F-17a): the scope file and the remodel table are digested exactly as the
						// freeze digested them; the partition file is read through its declared-sha256 check
						const replayScopeRead = readScopeFile();
						if (replayScopeRead.error) {
							next(replayScopeRead.error);
							return;
						}
						const replayRemodelRead = readRemodelTableBytes();
						if (replayRemodelRead.error) {
							next(replayRemodelRead.error);
							return;
						}
						const replayPartitionRead = readPartitionLabels();
						if (replayPartitionRead.error) {
							next(refuse.byName({ moduleName, what: `the frozen block for ${pairKey} cannot be replayed over its judgment partition file: ${replayPartitionRead.error}`, where: 're-judge required (--rebridge); the partition file is pinned by the sha256 its declaration states, and the declaration by the frozen declarationDigest' }).message);
							return;
						}
						const runDigestByHeaderName = {
							subjectScopeDigest: replayScopeRead.scopeDigest,
							remodelTableDigest: replayRemodelRead.remodelTableDigest,
						};
						const partitionStatement = replayPartitionRead.partitionFilePath === null ? 'no judgment partition declared' : `judgment partition file ${replayPartitionRead.partitionFilePath} matches its declared sha256, pinned through the frozen declarationDigest`;
						next('', { ...args, runDigestByHeaderName, partitionStatement });
					});
					taskList.push((args, next) => {
						// RE-VERIFY the block against the run: a drifted document, a re-versioned endpoint or a changed
						// declaration is refused by name ("re-judge required"), never replayed onto the wrong graph
						const driftList = [];
						Object.keys(args.sourceChannelDigestByKey).forEach((oneKey) => {
							if (block.header.sourceChannelDigestByKey[oneKey] !== args.sourceChannelDigestByKey[oneKey]) {
								driftList.push(`sourceChannelDigestByKey.${oneKey}`);
							}
						});
						if (block.header.hubVersion !== String(hubVersion)) {
							driftList.push(`hubVersion (block ${block.header.hubVersion}, run ${hubVersion})`);
						}
						if (block.header.sourceVersion !== String(sourceVersion)) {
							driftList.push(`sourceVersion (block ${block.header.sourceVersion}, run ${sourceVersion})`);
						}
						if (block.header.declarationDigest !== declarationDigest) {
							driftList.push('declarationDigest');
						}
						const digestDrift = replayDigestComparisonLib.replayDigestDriftListFor({ frozenHeader: block.header, runDigestByHeaderName: args.runDigestByHeaderName });
						if (digestDrift.error) {
							next(digestDrift.error);
							return;
						}
						digestDrift.driftList.forEach((oneDrift) => driftList.push(oneDrift));
						if (driftList.length) {
							next(refuse.byName({ moduleName, what: `the frozen block for ${pairKey} does not match this run: ${driftList.join('; ')}`, where: 're-judge required (--rebridge); a block is never replayed onto a drifted source, endpoint or declaration (BG-REPLAY f)' }).message);
							return;
						}
						say(`replay checks: ${replayDigestComparisonLib.REPLAY_COMPARED_DIGEST_LIST.map((oneEntry) => `${oneEntry.headerName} ${block.header[oneEntry.headerName] === null ? 'null (none declared, none found)' : 'matches'}`).join('; ')}; ${args.partitionStatement}`);
						next('', args);
					});
					taskList.push((args, next) => {
						// ⟪Build 22 part 2, D18 "record and refuse"⟫ the bases this block judged, against the bases this run stands on.
						// A block that records none (every block frozen before this build) replays as before and is reported unprotected.
						const blockRecordsJudgedBase = JUDGED_BASE_HEADER_NAME_LIST.every((oneHeaderName) => Object.prototype.hasOwnProperty.call(block.header, oneHeaderName));
						if (!blockRecordsJudgedBase) {
							report.judgedBaseCheck = { status: 'unprotected' };
							say(`judged bases: NOT RECORDED in block ${stored.decisionBlockHash.slice(0, 12)}… — replayed UNPROTECTED (a changed source or hub base would not be noticed)`);
							next('', args);
							return;
						}
						if (!runJudgedBase.recorded) {
							next(refuse.byName({ moduleName, what: `the frozen block for ${pairKey} records the base blocks it judged, but this run names none`, where: 'a protected block is replayed only by a run that says which bases it stands on (sourceBaseBlockRefId, hubBaseBlockRefId)' }).message);
							return;
						}
						const judgedBaseChangedList = JUDGED_BASE_HEADER_NAME_LIST.filter((oneHeaderName) => block.header[oneHeaderName] !== runJudgedBase.baseBlockRefIdByHeaderName[oneHeaderName])
							.map((oneHeaderName) => ({ headerName: oneHeaderName, frozen: block.header[oneHeaderName], found: runJudgedBase.baseBlockRefIdByHeaderName[oneHeaderName] }));
						if (judgedBaseChangedList.length === 0) {
							report.judgedBaseCheck = { status: 'matched' };
							say('judged bases: source and hub base blocks match the block');
							next('', args);
							return;
						}
						const changeText = judgedBaseChangedList.map((oneChange) => `${oneChange.headerName} (block ${oneChange.frozen}, run ${oneChange.found})`).join('; ');
						const changeConfirmed = runJudgedBase.confirmedBridgeNameList.indexOf(bridgeDeclaration.bridgeName) !== -1;
						if (!changeConfirmed) {
							next(refuse.byName({ moduleName, what: `the frozen block for ${pairKey}: judged base changed: ${changeText}`, where: `re-judge (--rebridge) or confirm (--confirmJudgedBaseChange=${bridgeDeclaration.bridgeName}) that the change is harmless to these judgments` }).message);
							return;
						}
						report.judgedBaseCheck = { status: 'confirmedChange', changedList: judgedBaseChangedList };
						say(`judged bases: CHANGED and CONFIRMED by the operator for ${bridgeDeclaration.bridgeName}: ${changeText}`);
						next('', args);
					});
					taskList.push((args, next) => materialiseAndReport({ block, decisionBlockHash: stored.decisionBlockHash, exportSssom: false }, next));
					pipeRunner(taskList.getList(), {}, (pipelineError, args) => {
						if (pipelineError) {
							callback(pipelineError);
							return;
						}
						callback('', args.runReport);
					});
				});
			};

			// -----------------------------------------------------------------
			// materialiseAndReport — shared tail: conflict lookup → writer → export? → runReport
			// -----------------------------------------------------------------
			const materialiseAndReport = ({ block, decisionBlockHash, exportSssom, cardByStableId }, tailCallback) => {
				const siblingPairKeyList = conflictDetectorLib.siblingPairKeyListFor({ registry, thisBridgeName: bridgeDeclaration.bridgeName, standardKey: bridgeDeclaration.standardKey, pairKeyPrefix, producerKind: bridgeDeclaration.producerKind });
				conflictDetector({ decisionStore: spec.decisionStore, siblingPairKeyList, thisBlock: block }, (conflictError, conflicts) => {
					if (conflictError) {
						tailCallback(conflictError);
						return;
					}
					// a conflict names a from-node (phase B4c): the subject, or under fan-out one instance of it
					const conflictedFromStableIdSet = new Set(conflicts.conflictList.map((oneConflict) => oneConflict.subjectStableId));
					report.conflictCount = conflicts.conflictList.length;
					report.conflictList = conflicts.conflictList;
					// BR7: the sibling list spans every (bridge × producerKind) key on the pairing, so it is never empty; "one plugin
					// on this pairing" means no OTHER registered bridgeName — the same bridge under another producerKind is still looked up
					const otherBridgeNameList = Array.from(new Set(siblingPairKeyList.map((oneSibling) => oneSibling.siblingBridgeName).filter((oneName) => oneName !== bridgeDeclaration.bridgeName))).sort();
					if (otherBridgeNameList.length === 0) {
						say(`0 conflicts (one plugin on this pairing — detector exercised by fixture only; ${siblingPairKeyList.length} sibling key(s) looked up under other producerKinds, ${conflicts.siblingBlockCount} found)`);
					} else {
						say(`${conflicts.conflictList.length} conflict(s) against ${conflicts.siblingBlockCount} sibling block(s) (${siblingPairKeyList.map((oneSibling) => `${oneSibling.siblingBridgeName}::${oneSibling.siblingProducerKind}`).join(', ')})`);
					}
					// a VIEW for the writer; the frozen block and its hash are untouched. A record without an instance list is dropped
					// whole when its subject conflicts, as before. A fanned-out record loses only its conflicted instances, so one
					// conflicting instance does not take the answer from the rest; it is dropped only when no instance is left.
					const materialisableBlock = {
						...block,
						decisionRecordList: block.decisionRecordList
							.map((oneRecord) => (oneRecord.instanceStableIdList === undefined ? oneRecord : { ...oneRecord, instanceStableIdList: oneRecord.instanceStableIdList.filter((instanceStableId) => !conflictedFromStableIdSet.has(instanceStableId)) }))
							.filter((oneRecord) => (oneRecord.instanceStableIdList === undefined ? !conflictedFromStableIdSet.has(oneRecord.subjectStableId) : oneRecord.instanceStableIdList.length > 0)),
					};
					const writerArgs = { inGraph, applyLabel: pairScopedLabel, sourceStandardName };
					const writerRefusal = graphSeamRulesLib.writerConstructionRefusal(writerArgs);
					if (writerRefusal) {
						tailCallback(writerRefusal.message);
						return;
					}
					const writer = graphWriterFactory(writerArgs);
					materialiserLib.materialiseBlock(
						{ block: materialisableBlock, decisionBlockHash, writer, sourceStandardName, sourceVersion: String(sourceVersion), hubName: block.header.hubName, hubVersion: String(hubVersion), mappingProviderUrl: bridgeDeclaration.mappingProvider === undefined ? null : bridgeDeclaration.mappingProvider.url, subjectMatchField, objectMatchField, runWindowMark: windowMark },
						(materialiseError, materialised) => {
							// ⟪JOB 5b⟫ close's SECOND argument carries the bridge door's loaded conservation
							// summary — what this writer actually merged, accumulated as it went. It must be
							// read HERE: the depGraph is destroyed after harvest, so a set re-derived later
							// would measure the graph twice and the written set never.
							writer.close((closeError, closeReport) => {
								const loadedConservationSummary = closeReport === undefined || closeReport === null
									? undefined
									: closeReport.loadedConservationSummary;
								if (materialiseError) {
									tailCallback(materialiseError);
									return;
								}
								if (closeError) {
									tailCallback(closeError);
									return;
								}
								const conflictRecordWrite = (afterConflicts) => {
									if (!conflicts.conflictList.length || !spec.matchForensics || typeof spec.matchForensics.appendRecord !== 'function') {
										afterConflicts('');
										return;
									}
									spec.matchForensics.appendRecord({ pairKey, generation: block.header.generation, record: { kind: 'MappingReview', conflictList: conflicts.conflictList } }, afterConflicts);
								};
								conflictRecordWrite((reviewError) => {
									if (reviewError) {
										tailCallback(`${moduleName}: MappingReview trail: ${reviewError}`);
										return;
									}
									const finish = (sssomExportPath) => {
										const counts = { cardinalityCensus: block.header.cardinalityCensus, contentionCensus: block.header.contentionCensus, edgesWritten: materialised.edgesWritten, conflictCount: report.conflictCount, judgeSpend: report.judgeSpend, refusalCount: report.refusalList.length, discardedPredicateKeyCount: report.discardedPredicateKeyCount, ...(report.owningConstructDefinitionCoverage === null ? {} : { owningConstructDefinitionCoverage: report.owningConstructDefinitionCoverage }), ...(report.outOfHubScopeList === undefined ? {} : { outOfHubScopeList: report.outOfHubScopeList }), ...(report.judgedBaseCheck === undefined ? {} : { judgedBaseCheck: report.judgedBaseCheck }) };
										say(`materialised ${materialised.edgesWritten} edge(s) under ${pairScopedLabel} from block ${decisionBlockHash.slice(0, 12)}… (${mode})`);
										const note = mode === MODE_MATERIALISE ? `replayed frozen block ${decisionBlockHash} for ${pairKey}` : `re-judged and froze block ${decisionBlockHash} for ${pairKey}`;
										tailCallback('', { runReport: runReportFor({ decisionBlockHash, blocksDecisionBlock: { decisionBlockHash, pairKey, generation: block.header.generation }, edgesWritten: materialised.edgesWritten, counts, sssomExportPath, note, loadedConservationSummary }), writtenEdgeList: materialised.writtenEdgeList, report });
									};
									if (!exportSssom) {
										finish(null);
										return;
									}
									// ⟪odite DR, gate 5⟫ a CITATION exports no SSSOM (it makes no mapping claim; TQ Q23): the absence is declared
									// beside where the .sssom.tsv would be, and sssomExportPath stays null as on a materialise run
									if (bridgeDeclaration.pairingKind === bridgePluginContractLib.CITATION_PAIRING_KIND) {
										sssomExporterLib.writeSssomAbsence({ decisionBlockHash, pairKey, pairingKind: bridgeDeclaration.pairingKind, outputDirPath: path.join(spec.matchForensics.baseDirPath, pairKey) }, (absenceError, absence) => {
											if (absenceError) {
												tailCallback(absenceError);
												return;
											}
											say(`no SSSOM for this citation block (${absence.reason}) → ${absence.outputPath}`);
											finish(null);
										});
										return;
									}
									const outputPath = path.join(spec.matchForensics.baseDirPath, pairKey, `${decisionBlockHash}.sssom.tsv`);
									// mappingProvider and mappingTool are mutually exclusive at set level, by producerKind: the
									// exporter refuses a provider on an inferred set and refuses a missing tool on one
									// (RULING §11.7 (c), amended 2026-08-17). Neither is defaulted — an undeclared key is
									// simply not put in the object.
									const setLevelSlots = {
										...(bridgeDeclaration.mappingProvider === undefined ? {} : { mappingProvider: bridgeDeclaration.mappingProvider }),
										...(bridgeDeclaration.mappingTool === undefined ? {} : { mappingTool: `${bridgeDeclaration.mappingTool.name} ${bridgeDeclaration.mappingTool.version}+${declarationDigest.slice(0, 12)}` }),
										subjectSource: sourceStandardName,
										subjectSourceVersion: String(sourceVersion),
										objectSource: block.header.hubName,
										objectSourceVersion: String(hubVersion),
										...(subjectMatchField === null ? {} : { subjectMatchField }),
										objectMatchField,
										subjectCuriePrefix: bridgeDeclaration.subjectCuriePrefix,
										...(bridgeDeclaration.additionalSubjectCuriePrefixList === undefined ? {} : { additionalSubjectCuriePrefixList: bridgeDeclaration.additionalSubjectCuriePrefixList.slice() }),
										[predicateSourceLib.PREDICATE_SOURCE_KIND_REGISTRY[bridgeDeclaration.predicateSource.kind].provenanceSlotName]: labelTableOf(bridgeDeclaration),
									};
									const curieMap = { [bridgeDeclaration.subjectCuriePrefix]: `urn:educore:${bridgeDeclaration.standardKey}:`, [bridgeDeclaration.sourceCuriePrefix.prefix]: bridgeDeclaration.sourceCuriePrefix.iri, [OBJECT_MATCH_FIELD_HUB_PREFIX]: `urn:educore:hub:${block.header.hubName}:` };
									// ⟪ctdlHub P6⟫ every additional subject prefix is declared in curie_map beside the first
									const subjectAwareCurieMap = bridgeDeclaration.additionalSubjectCuriePrefixList === undefined ? curieMap : bridgeDeclaration.additionalSubjectCuriePrefixList.reduce((soFar, onePrefix) => ({ ...soFar, [onePrefix]: `urn:educore:${bridgeDeclaration.standardKey}:${onePrefix}:` }), curieMap);
									sssomExporterLib.toSssomTsv({ decisionBlock: block, decisionBlockHash, cardByStableId, curieMap: subjectAwareCurieMap, setLevelSlots, outputPath }, (exportError, exported) => {
										if (exportError) {
											tailCallback(exportError);
											return;
										}
										say(`SSSOM/TSV ${exported.rowCount} row(s) over ${exported.subjectCount} subject(s) → ${exported.outputPath}`);
										finish(exported.outputPath);
									});
								});
							});
						},
					);
				});
			};

			// =================================================================
			// RE-JUDGE (rebridge: true): §5.2–§5.6 → freeze → save → materialise → export → report
			// =================================================================
			const rejudgeMode = () => {
				const taskList = new taskListPlus();

				// STEP 1 — the reader (ONE flatten, two views); cards; subjects
				const readPropertyCardPool = (args, next) => {
					const readerArgs = { inGraph, dependencyStandardNameList: [sourceStandardName, hubToken], sourceStandardName, blindingDeclaration: bridgeDeclaration.blindingDeclaration, hubName: hubStandardName };
					const readerRefusal = graphSeamRulesLib.readerConstructionRefusal(readerArgs);
					if (readerRefusal) {
						next(readerRefusal.message);
						return;
					}
					const reader = graphReaderFactory(readerArgs);
					say(`blinding declaration echoed by name before the first read: [${bridgeDeclaration.blindingDeclaration.join(', ')}]`);
					reader.readHubCards({ referenceTier: PROPERTY_TIER }, (cardError, cardList) => {
						if (cardError) {
							next(`${moduleName}: readHubCards: ${cardError}`);
							return;
						}
						if (cardList.length === 0) {
							next(refuse.byName({ moduleName, what: 'the hub double / graph carries ZERO property-tier cards', where: 'an empty pool is never a mapping run (BG-EMPTY)' }).message);
							return;
						}
						// ⟪ctdlHub P5⟫ asserted on the FILTERED set: the reader returned only hubStandardName's cards, so a second hub
						// here means the scope failed, and it is refused by name rather than mixed into one pool
						const hubNameSet = new Set(cardList.map((oneCard) => oneCard.hubName));
						if (hubNameSet.size !== 1) {
							next(refuse.byName({ moduleName, what: `the cards name ${hubNameSet.size} hubs (${Array.from(hubNameSet).join(', ')})`, where: 'a pairing has ONE hub' }).message);
							return;
						}
						const hubName = cardList[0].hubName;
						const hubVersionOnCards = new Set(cardList.map((oneCard) => String(oneCard.hubVersion)));
						if (hubVersionOnCards.size !== 1 || !hubVersionOnCards.has(String(hubVersion))) {
							next(refuse.byName({ moduleName, what: `the cards carry hubVersion ${Array.from(hubVersionOnCards).join(', ')} but config.hubVersion is ${hubVersion}`, where: 'a re-versioned endpoint is refused, never guessed' }).message);
							return;
						}
						const cardListByCanonicalKey = classificationLib.makeCardListByCanonicalKey({ cardList });
						const contention = censusLib.contentionCensus({ cardListByCanonicalKey, tier: PROPERTY_TIER });
						const cardByStableId = cardList.reduce((soFar, oneCard) => ({ ...soFar, [oneCard.stableId]: oneCard }), {});
						say(`cards: ${contention.cardCount} / distinct keys ${contention.distinctKeyCount} / contended ${contention.contendedKeyCount} / worst ${contention.worstContention} (measured this run)`);
						reader.readSubjectNodes((subjectError, subjectNodeList) => {
							if (subjectError) {
								next(`${moduleName}: readSubjectNodes: ${subjectError}`);
								return;
							}
							if (subjectNodeList.length === 0) {
								next(refuse.byName({ moduleName, what: `the source standard '${sourceStandardName}' has ZERO forged nodes in the dependency graph`, where: 'the source scope is EXACT (BR-023); nothing to map' }).message);
								return;
							}
							const subjectNodeByStableId = subjectNodeList.reduce((soFar, oneNode) => ({ ...soFar, [oneNode.stableId]: oneNode }), {});
							next('', { ...args, reader, cardList, cardListByCanonicalKey, contention, cardByStableId, hubName, subjectNodeList, subjectNodeByStableId });
						});
					});
				};

				// STEP 1 ⟪ctdlHub P6⟫ — THE POOL'S OWN POPULATION, by the acquisition row's poolProducerKind (a registry keyed by the row's
				// member, never a test of the basis name). The hub-card bases read the hub's PROPERTY cards as they always have
				// (readPropertyCardPool, byte-unchanged). Declared identity reads the target hub's TERM cards keyed by termIri; a declared
				// bridge reads the target standard's BASE nodes (indexed for its rules, keyed per raw target in STEP 6, where the targets
				// are known). Neither reads the property cards: their pool is not those cards, and a property card's embedding (which
				// shapeHubCardList requires) is no business of a basis that judges nothing.
				const readOwnPopulationPool = ({ populationRead }) => (args, next) => {
					const readerArgs = { inGraph, dependencyStandardNameList: [sourceStandardName, hubToken], sourceStandardName, blindingDeclaration: bridgeDeclaration.blindingDeclaration, hubName: hubStandardName };
					const readerRefusal = graphSeamRulesLib.readerConstructionRefusal(readerArgs);
					if (readerRefusal) {
						next(readerRefusal.message);
						return;
					}
					const reader = graphReaderFactory(readerArgs);
					say(`blinding declaration echoed by name before the first read of its own pool: [${bridgeDeclaration.blindingDeclaration.join(', ')}]`);
					populationRead({ ...args, reader, hubName: hubStandardName }, (populationError, populated) => {
						if (populationError) {
							next(populationError);
							return;
						}
						reader.readSubjectNodes((subjectError, subjectNodeList) => {
							if (subjectError) {
								next(`${moduleName}: readSubjectNodes: ${subjectError}`);
								return;
							}
							if (subjectNodeList.length === 0) {
								next(refuse.byName({ moduleName, what: `the source standard '${sourceStandardName}' has ZERO forged nodes in the dependency graph`, where: 'the source scope is EXACT (BR-023); nothing to map' }).message);
								return;
							}
							const subjectNodeByStableId = subjectNodeList.reduce((soFar, oneNode) => ({ ...soFar, [oneNode.stableId]: oneNode }), {});
							next('', { ...populated, subjectNodeList, subjectNodeByStableId });
						});
					});
				};
				// readTargetStandardBaseNodes — the pool population of a basis whose object is a BASE node of the target standard (a declared
				// bridge; declared identity onto the forged node): the base nodes and the member edges its rules walk, indexed for them
				const readTargetStandardBaseNodes = (args, next) => {
					const memberEdgeTypeList = Array.from(new Set(bridgeDeclaration.declaredTargetRuleList.filter((oneRule) => oneRule.memberEdgeType !== undefined).map((oneRule) => oneRule.memberEdgeType))).sort();
					args.reader.readTargetStandardRecords({ edgeTypeList: memberEdgeTypeList }, (targetError, target) => {
						if (targetError) {
							next(`${moduleName}: readTargetStandardRecords: ${targetError}`);
							return;
						}
						if (target.recordList.length === 0) {
							next(refuse.byName({ moduleName, what: `the target standard '${hubStandardName}' has ZERO base nodes in the dependency graph`, where: 'a declared bridge resolves its targets to the target standard\'s base nodes; restore its base block (BG-EMPTY)' }).message);
							return;
						}
						const declaredTargetIndex = declaredTargetResolutionLib.targetIndexFor({ targetRecordList: target.recordList, targetEdgeList: target.edgeList });
						// the materialiser and the exporter read an object by stableId; a base node is flattened as a card is
						const cardByStableId = target.recordList.reduce((soFar, oneRecord) => ({ ...soFar, [oneRecord.stableId]: { ...oneRecord.properties, stableId: oneRecord.stableId } }), {});
						say(`target base nodes (the pool of a declared bridge): ${target.recordList.length} '${hubStandardName}' node(s), ${target.edgeList.length} ${memberEdgeTypeList.join('/') || '(no)'} edge(s); ${bridgeDeclaration.declaredTargetRuleList.length} declared rule(s)`);
						next('', { ...args, cardList: null, cardListByCanonicalKey: null, contention: null, cardByStableId, declaredTargetIndex });
					});
				};
				const POOL_POPULATION_READ_BY_PRODUCER_KIND = Object.freeze({
					canonicalKeyIndex: readPropertyCardPool,
					vectorRetrieval: readPropertyCardPool,
					termIriIndex: readOwnPopulationPool({ populationRead: (args, next) => {
						args.reader.readHubTermCards((termError, termCardList) => {
							if (termError) {
								next(`${moduleName}: readHubTermCards: ${termError}`);
								return;
							}
							if (termCardList.length === 0) {
								next(refuse.byName({ moduleName, what: `hub '${args.hubName}' carries ZERO term-tier cards`, where: 'declared identity joins on the target hub\'s TERM cards; a hub without the term tier cannot be its target (BG-EMPTY)' }).message);
								return;
							}
							const termVersionSet = new Set(termCardList.map((oneCard) => String(oneCard.hubVersion)));
							if (termVersionSet.size !== 1 || !termVersionSet.has(String(hubVersion))) {
								next(refuse.byName({ moduleName, what: `the term cards carry hubVersion ${Array.from(termVersionSet).join(', ')} but config.hubVersion is ${hubVersion}`, where: 'a re-versioned endpoint is refused, never guessed' }).message);
								return;
							}
							const cardListByCanonicalKey = classificationLib.makeCardListByJoinField({ cardList: termCardList, joinFieldName: acquisitionRow.targetKeyTupleField });
							const contention = censusLib.contentionCensus({ cardListByCanonicalKey, tier: graphSeamRulesLib.TERM_REFERENCE_TIER });
							const cardByStableId = termCardList.reduce((soFar, oneCard) => ({ ...soFar, [oneCard.stableId]: oneCard }), {});
							say(`term cards (the pool of declared identity): ${contention.cardCount} / distinct ${acquisitionRow.targetKeyTupleField} ${contention.distinctKeyCount} / contended ${contention.contendedKeyCount}`);
							next('', { ...args, cardList: termCardList, cardListByCanonicalKey, contention, cardByStableId });
						});
					} }),
					declaredTargetIndex: readOwnPopulationPool({ populationRead: (args, next) => readTargetStandardBaseNodes(args, next) }),
					// ⟪hubGeneration phase 0⟫ declared identity onto the forged node reads the same population as a declared bridge: the target
					// standard's base nodes, indexed for the hub's rules
					identityTargetIndex: readOwnPopulationPool({ populationRead: (args, next) => readTargetStandardBaseNodes(args, next) }),
				});
				taskList.push((args, next) => POOL_POPULATION_READ_BY_PRODUCER_KIND[acquisitionRow.poolProducerKind](args, next));

				// STEP 2 — verify document channels; digest forgedGraph channels from the subject nodes
				taskList.push((args, next) => {
					verifyDocumentChannels((verifyError, verified) => {
						if (verifyError) {
							next(verifyError);
							return;
						}
						next('', { ...args, sourceChannelDigestByKey: { ...verified.sourceChannelDigestByKey }, sourceChannelPathByKey: verified.sourceChannelPathByKey });
					});
				});

				// STEP 2b — a forgedGraph channel is digested from its UNBLINDED channel values, read through forWalk
				// (the blinded readSubjectNodes view lacks them by design): channelKey + sha256 over the sorted rows
				taskList.push((args, next) => {
					const forgedChannelList = bridgeDeclaration.sourceChannelList.filter((oneChannel) => oneChannel.sourceKind === 'forgedGraph');
					if (forgedChannelList.length === 0) {
						next('', args);
						return;
					}
					const walkView = args.reader.forWalk({ channelPropertyList: walkChannelPropertyList(bridgeDeclaration) });
					walkView.readSourceNodes({}, (readError, walkRecordList) => {
						if (readError) {
							next(`${moduleName}: forgedGraph digest read: ${readError}`);
							return;
						}
						const sourceChannelDigestByKey = { ...args.sourceChannelDigestByKey };
						forgedChannelList.forEach((oneChannel) => {
							const rowText = walkRecordList
								.slice()
								.sort((leftNode, rightNode) => compareStrings(leftNode.stableId, rightNode.stableId))
								.map((oneNode) => canonicalJson([oneNode.stableId].concat(oneChannel.channelPropertyList.map((oneName) => (oneNode.properties[oneName] === undefined ? null : oneNode.properties[oneName])))))
								.join('\n');
							sourceChannelDigestByKey[oneChannel.channelKey] = `forgedGraph:${sha256Hex(rowText)}`;
						});
						next('', { ...args, sourceChannelDigestByKey });
					});
				});

				// STEP 3 — the WALK (once per run) + assertion validation + channelReport reconciliation
				// A basis whose acquisition row names NO walkChannelSourceKind walks nothing: there is no document and
				// no forged-graph channel to read, so there are no assertions and the walk hook is FORBIDDEN for it
				// (RULING §11.9/§11.11). The step yields the empty walk explicitly rather than being deleted, so the
				// reconciliation members downstream exist and read honestly as zero instead of undefined.
				taskList.push((args, next) => {
					if (acquisitionRow.walkChannelSourceKind === null) {
						next('', { ...args, assertionList: [], channelReport: {}, refusedValueTierAssertionCount: 0 });
						return;
					}
					const walkView = args.reader.forWalk({ channelPropertyList: walkChannelPropertyList(bridgeDeclaration) });
					// the argument object handed to a hook is a CLOSED shape: a Proxy throws by name on any other read (BG-CONTAIN)
					const hookArgs = graphSeamRulesLib.closedHookArgs({ sourceChannelPathByKey: { ...args.sourceChannelPathByKey }, sourceReader: walkView, xLog });
					bridgeHooks.walkSourceAssertions(hookArgs, (walkError, walked) => {
						if (walkError) {
							next(`${moduleName}: walkSourceAssertions: ${walkError}`);
							return;
						}
						if (!isPlainObject(walked) || !Array.isArray(walked.assertionList) || !isPlainObject(walked.channelReport)) {
							next(refuse.byName({ moduleName, what: 'walkSourceAssertions returned no { assertionList, channelReport }', where: 'the walk contract (SPEC §4.2)' }).message);
							return;
						}
						if (walked.assertionList.length === 0) {
							next(refuse.byName({ moduleName, what: 'the walk yielded an EMPTY assertion set', where: 'an empty source is refused by name, never frozen green (BR-094, BG-EMPTY)' }).message);
							return;
						}
						const channelKeyList = bridgeDeclaration.sourceChannelList.map((oneChannel) => oneChannel.channelKey);
						// channelReport per declared channel, every term present, reconciliation at zero
						for (let channelIndex = 0; channelIndex < channelKeyList.length; channelIndex++) {
							const oneKey = channelKeyList[channelIndex];
							const oneReport = walked.channelReport[oneKey];
							if (!isPlainObject(oneReport)) {
								next(refuse.byName({ moduleName, what: `channelReport lacks channel '${oneKey}'`, where: 'every declared channel reports rowsRead, assertionsYielded, sentinelDropped, malformedRows, valueTierRows' }).message);
								return;
							}
							const missingTerm = CHANNEL_REPORT_KEY_LIST.find((oneTerm) => !Number.isInteger(oneReport[oneTerm]));
							if (missingTerm !== undefined) {
								next(refuse.byName({ moduleName, what: `channelReport['${oneKey}'].${missingTerm} is not an integer`, where: 'reconciliation needs every term' }).message);
								return;
							}
							if (oneReport.rowsRead !== oneReport.assertionsYielded + oneReport.sentinelDropped + oneReport.malformedRows + oneReport.valueTierRows) {
								next(refuse.byName({ moduleName, what: `channel '${oneKey}' does not reconcile: rowsRead ${oneReport.rowsRead} ≠ assertionsYielded ${oneReport.assertionsYielded} + sentinelDropped ${oneReport.sentinelDropped} + malformedRows ${oneReport.malformedRows} + valueTierRows ${oneReport.valueTierRows}`, where: 'reconciliation at zero per channel (BG-INPUT e)' }).message);
								return;
							}
						}
						const yieldedByChannel = {};
						for (let assertionIndex = 0; assertionIndex < walked.assertionList.length; assertionIndex++) {
							const oneAssertion = walked.assertionList[assertionIndex];
							if (!isPlainObject(oneAssertion)) {
								next(refuse.byName({ moduleName, what: `assertion ${assertionIndex} is not an object`, where: 'the walk yields assertion objects' }).message);
								return;
							}
							const forbidden = WALK_ASSERTION_FORBIDDEN_KEY_LIST.find((oneName) => Object.prototype.hasOwnProperty.call(oneAssertion, oneName));
							if (forbidden !== undefined) {
								next(refuse.byName({ moduleName, what: `assertion ${assertionIndex} (${JSON.stringify(oneAssertion.sourceLocator)}) carries '${forbidden}'`, where: 'a plugin never sets resolution / confidence / matchBasis / mappingMethod / objectStableId / a card stableId (BR-022)' }).message);
								return;
							}
							const unknownKey = Object.keys(oneAssertion).find((oneName) => WALK_ASSERTION_KEY_LIST.indexOf(oneName) === -1 && oneName !== 'consistencyCheckValueByColumn');
							if (unknownKey !== undefined) {
								next(refuse.byName({ moduleName, what: `assertion ${assertionIndex} carries unknown key '${unknownKey}'`, where: `the assertion shape is ${WALK_ASSERTION_KEY_LIST.join(', ')} (+ consistencyCheckValueByColumn)` }).message);
								return;
							}
							if (channelKeyList.indexOf(oneAssertion.channelKey) === -1) {
								next(refuse.byName({ moduleName, what: `assertion ${assertionIndex} names channel '${oneAssertion.channelKey}', which is not declared`, where: 'sourceChannelList' }).message);
								return;
							}
							if (!Array.isArray(oneAssertion.rawTargetList) || oneAssertion.rawTargetList.length === 0 || oneAssertion.rawTargetList.some((oneTarget) => !isPlainObject(oneTarget) || typeof oneTarget.sourceColumnName !== 'string' || oneTarget.rawValue === undefined)) {
								next(refuse.byName({ moduleName, what: `assertion ${assertionIndex} rawTargetList is not a non-empty list of { sourceColumnName, rawValue }`, where: 'EVERY id the row names, in row order (BR-133)' }).message);
								return;
							}
							if (!isPlainObject(oneAssertion.tupleFieldValues) || !isPlainObject(oneAssertion.subjectIdentity) || !isPlainObject(oneAssertion.sourceLocator)) {
								next(refuse.byName({ moduleName, what: `assertion ${assertionIndex} lacks tupleFieldValues / subjectIdentity / sourceLocator objects`, where: 'the assertion shape (SPEC §4.2)' }).message);
								return;
							}
							yieldedByChannel[oneAssertion.channelKey] = (yieldedByChannel[oneAssertion.channelKey] || 0) + 1;
						}
						channelKeyList.forEach((oneKey) => {
							if ((yieldedByChannel[oneKey] || 0) !== walked.channelReport[oneKey].assertionsYielded) {
								report.refusalList.push({ kind: 'channelReportDrift', channelKey: oneKey, detail: `assertionsYielded ${walked.channelReport[oneKey].assertionsYielded} but ${yieldedByChannel[oneKey] || 0} assertions carry this channelKey` });
							}
						});
						const drift = report.refusalList.find((oneRefusal) => oneRefusal.kind === 'channelReportDrift');
						if (drift) {
							next(refuse.byName({ moduleName, what: `channel '${drift.channelKey}': ${drift.detail}`, where: 'assertionsYielded EQUALS the assertions carrying that channelKey' }).message);
							return;
						}
						const refusedValueTierAssertionCount = bridgeDeclaration.sourceChannelList.filter((oneChannel) => oneChannel.tier === 'value').reduce((soFar, oneChannel) => soFar + walked.channelReport[oneChannel.channelKey].valueTierRows, 0);
						say(`walk: ${walked.assertionList.length} assertion(s) over ${channelKeyList.length} channel(s); value-tier rows refused and counted: ${refusedValueTierAssertionCount}`);
						next('', { ...args, assertionList: walked.assertionList, channelReport: walked.channelReport, refusedValueTierAssertionCount });
					});
				});

				// STEP 4 — targets: sentinel drop, transforms (empty cell = ABSENT), consistency checks, label census, refused rows
				// Every one of these operates on WALK ASSERTIONS (sentinels, tuple transforms, the label table). With no
				// assertions there is nothing to prepare; the counters are yielded at zero by name.
				taskList.push((args, next) => {
					if (acquisitionRow.walkChannelSourceKind === null) {
						next('', { ...args, preparedList: [], sentinelDroppedCount: 0, sentinelLabelledRowCount: 0, labelRefusedCount: 0 });
						return;
					}
					const channelByKey = bridgeDeclaration.sourceChannelList.reduce((soFar, oneChannel) => ({ ...soFar, [oneChannel.channelKey]: oneChannel }), {});
					const preparedList = [];
					let sentinelDroppedCount = 0;
					const consistencyReport = [];
					const consistencyRefusalList = [];
					const isSentinelAssertion = (oneAssertion) => oneAssertion.rawTargetList.every((oneTarget) => isSentinelRawValue({ channel: channelByKey[oneAssertion.channelKey], rawValue: oneTarget.rawValue }));
					const census = predicateSourceLib.labelCensus({ predicateSource: bridgeDeclaration.predicateSource, assertionList: args.assertionList, isSentinelAssertion, subjectKeyFor: (oneAssertion) => subjectGroupingLib.subjectKeyFor({ subjectIdentity: bridgeDeclaration.subjectIdentity, assertion: oneAssertion }) });
					if (census.error) {
						next(census.error.message);
						return;
					}
					for (let assertionIndex = 0; assertionIndex < args.assertionList.length; assertionIndex++) {
						const oneAssertion = args.assertionList[assertionIndex];
						const channel = channelByKey[oneAssertion.channelKey];
						if (isSentinelAssertion(oneAssertion)) {
							sentinelDroppedCount += 1;
							continue;
						}
						if (census.refusedRowIndexSet.has(assertionIndex)) {
							const labelRow = predicateSourceLib.labelRowFor({ predicateSource: bridgeDeclaration.predicateSource, assertion: oneAssertion });
							report.refusalList.push({ kind: 'labelRefused', sourceLocator: oneAssertion.sourceLocator, sourceLabel: labelRow.sourceLabel, reason: labelRow.reason });
							continue;
						}
						// tuple fields other than canonicalKey: an empty cell is ABSENT; '' is refused by name
						const suppliedTupleFields = {};
						let fieldFault = null;
						Object.keys(bridgeDeclaration.tupleFieldColumnMap)
							.filter((oneField) => oneField !== acquisitionRow.targetKeyTupleField)
							.forEach((oneField) => {
								const rawValue = oneAssertion.tupleFieldValues[oneField];
								if (rawValue === undefined || rawValue === null) {
									return;
								}
								if (rawValue === '') {
									fieldFault = refuse.byName({ moduleName, what: `assertion ${JSON.stringify(oneAssertion.sourceLocator)} carries tuple field '${oneField}' as '' (empty string)`, where: 'an empty cell is ABSENT (omit the key), never \'\' and never defaulted (BG-INPUT c)' });
									return;
								}
								const transformed = transformRegistryLib.applyTransform({ transformName: bridgeDeclaration.tupleFieldColumnMap[oneField].transform, rawValue: String(rawValue) });
								if (transformed.error) {
									fieldFault = refuse.byName({ moduleName, what: `assertion ${JSON.stringify(oneAssertion.sourceLocator)} tuple field '${oneField}': ${transformed.error}`, where: 'TRANSFORM_REGISTRY' });
									return;
								}
								suppliedTupleFields[oneField] = transformed.value;
							});
						if (fieldFault) {
							next(fieldFault.message);
							return;
						}
						// every raw target → canonicalKey through the declared transform; sentinel targets dropped
						const targetKeyList = [];
						let targetFault = null;
						oneAssertion.rawTargetList.forEach((oneTarget) => {
							if (isSentinelRawValue({ channel, rawValue: oneTarget.rawValue })) {
								return;
							}
							const transformed = transformRegistryLib.applyTransform({ transformName: bridgeDeclaration.tupleFieldColumnMap[acquisitionRow.targetKeyTupleField].transform, rawValue: String(oneTarget.rawValue) });
							if (transformed.error) {
								targetFault = refuse.byName({ moduleName, what: `assertion ${JSON.stringify(oneAssertion.sourceLocator)} target ${JSON.stringify(oneTarget.rawValue)}: ${transformed.error}`, where: 'the canonicalKey transform' });
								return;
							}
							targetKeyList.push(transformed.value);
						});
						if (targetFault) {
							next(targetFault.message);
							return;
						}
						// consistency checks against canonicalKey (refuse | report); card.<property> checks are settled after resolution
						let rowRefused = false;
						bridgeDeclaration.consistencyCheckColumnList.forEach((oneCheck) => {
							const rawValue = oneAssertion.consistencyCheckValueByColumn === undefined ? undefined : oneAssertion.consistencyCheckValueByColumn[oneCheck.column];
							if (rawValue === undefined || rawValue === null || rawValue === '') {
								return;
							}
							const transformed = transformRegistryLib.applyTransform({ transformName: oneCheck.transform, rawValue: String(rawValue) });
							if (oneCheck.against === 'canonicalKey') {
								const agrees = !transformed.error && targetKeyList.indexOf(transformed.value) !== -1;
								if (!agrees) {
									if (oneCheck.disposition === 'refuse') {
										rowRefused = true;
										consistencyRefusalList.push({ kind: 'consistencyRefused', sourceLocator: oneAssertion.sourceLocator, column: oneCheck.column, rawValue: String(rawValue), against: 'canonicalKey', targetKeyList: targetKeyList.slice() });
									} else {
										consistencyReport.push({ sourceLocator: oneAssertion.sourceLocator, column: oneCheck.column, rawValue: String(rawValue), against: 'canonicalKey', disagrees: true });
									}
								}
							}
						});
						if (rowRefused) {
							continue;
						}
						const labelRow = predicateSourceLib.labelRowFor({ predicateSource: bridgeDeclaration.predicateSource, assertion: oneAssertion });
						preparedList.push({ ...oneAssertion, suppliedTupleFields, targetKeyList, labelRow, valueTier: channel.tier === 'value' || oneAssertion.tupleFieldValues.valueKey !== undefined, lossyEcho: targetKeyList.length > 1 });
					}
					report.refusalList.push(...consistencyRefusalList);
					report.consistencyReport = consistencyReport;
					if (preparedList.length === 0) {
						next(refuse.byName({ moduleName, what: 'after sentinel drop and row refusals, NO assertion remains', where: 'never an empty block frozen green (BG-EMPTY)' }).message);
						return;
					}
					next('', { ...args, preparedList, sentinelDroppedCount, sentinelLabelledRowCount: census.sentinelLabelledRowCount, labelRefusedCount: census.labelRefusedCount });
				});

				// STEP 5 — SUBJECT GROUPS. Which producer builds them is a member of the acquisition row (RULING
				// §11.11, approved SABLE_RIVER 2026-08-17). The two rows below are the whole difference between a
				// documentary bridge and a retrieved one at this step; nothing here tests a matchBasis NAME.
				const subjectGroupProducerByKind = Object.freeze({
					// walkAssertion — subjects come from the WALK: group assertions, window, resolve identity through the
					// plugin's subjectStableIdFor hook, merge, collide. Byte-unchanged from before the registry existed.
					walkAssertion: (args, next) => {
					const grouped = subjectGroupingLib.groupBySubject({ assertionList: args.preparedList, subjectIdentity: bridgeDeclaration.subjectIdentity });
					if (grouped.error) {
						next(grouped.error.message);
						return;
					}
					const sortedGroupList = grouped.subjectGroupList.slice().sort((leftGroup, rightGroup) => compareStrings(leftGroup.subjectKey, rightGroup.subjectKey));
					const windowed = sourceWindowLib.applySourceSelection(sortedGroupList.map((oneGroup) => ({ stableId: oneGroup.subjectKey, group: oneGroup })), { limit: spec.config.limit, offset: spec.config.offset, subjectStableIdList: spec.config.subjectStableIdList });
					if (windowed.error) {
						next(`${moduleName}: ${windowed.error}`);
						return;
					}
					const subjectGroupList = windowed.sourceNodes.map((oneEntry) => oneEntry.group);
					if (windowed.window) {
						say(sourceWindowLib.describeWindow(windowed.window));
					}
					const walkView = args.reader.forWalk({ channelPropertyList: walkChannelPropertyList(bridgeDeclaration) });
					let hookCallCount = 0;
					const subjectIdentityList = subjectGroupList.map((oneGroup) => ({ subjectKey: oneGroup.subjectKey, subjectIdentity: { ...oneGroup.subjectIdentity } }));
					hookCallCount += 1;
					bridgeHooks.subjectStableIdFor(graphSeamRulesLib.closedHookArgs({ subjectIdentityList, sourceReader: walkView, xLog }), (resolveError, resolved) => {
						if (resolveError) {
							next(`${moduleName}: subjectStableIdFor: ${resolveError}`);
							return;
						}
						if (!isPlainObject(resolved) || !isPlainObject(resolved.resolutionBySubjectKey)) {
							next(refuse.byName({ moduleName, what: 'subjectStableIdFor returned no { resolutionBySubjectKey }', where: 'the hook contract (SPEC §4.2)' }).message);
							return;
						}
						const merged = subjectGroupingLib.verifyResolutionAndMerge({ subjectGroupList, resolutionBySubjectKey: resolved.resolutionBySubjectKey, subjectNodeStableIdSet: new Set(Object.keys(args.subjectNodeByStableId)) });
						merged.sourceGapList.forEach((oneGap) => report.refusalList.push({ kind: 'sourceGap', subjectKey: oneGap.subjectKey, reason: oneGap.reason, detail: oneGap.detail }));
						merged.subjectCollisionList.forEach((oneCollision) => report.refusalList.push({ kind: 'subjectCollision', subjectStableId: oneCollision.subjectStableId, assertingSubjectList: oneCollision.assertingSubjectList, targetSetBySubjectKey: oneCollision.targetSetBySubjectKey }));
						report.subjectNodeReport = { subjectCount: subjectGroupList.length, resolved: merged.leafList.length + merged.subjectCollisionList.length, refused: merged.sourceGapList.length, leaves: merged.leafList.length, manyToOneSubjectCount: merged.manyToOneSubjectCount, collisions: merged.subjectCollisionList.length, hookCallCount };
						say(`subjects: ${subjectGroupList.length} distinct; leaves ${merged.leafList.length}; sourceGap ${merged.sourceGapList.length}; subjectCollision ${merged.subjectCollisionList.length} (subjectStableIdFor called ${hookCallCount}×)`);
						// a documentary basis has no scope file: every walked subject group is in scope (W-B-9)
						next('', { ...args, subjectGroupList, leafList: merged.leafList, sourceGapList: merged.sourceGapList, subjectCollisionList: merged.subjectCollisionList, manyToOneSubjectCount: merged.manyToOneSubjectCount, windowMark, labelledSubjectCount: subjectGroupList.length, inScopeSubjectCount: subjectGroupList.length });
					});
					},
					// graphLabel — subjects ARE graph nodes carrying the declared label, narrowed to a declared evaluation
					// scope. There is no walk, so there are no assertions, no identity resolution (a node IS its stableId —
					// this is what "subjectStableIdFor = identity" means, and it is why the hook is FORBIDDEN on this
					// basis), no merge and no collision: two distinct nodes are two distinct subjects by construction.
					// The retrieval reads happen HERE, once for the whole run, through the DECLARED method's row
					// (candidateRetrievalMethodRegistry.js): the purpose-scoped forRetrieval() view for vectors, the evidence
					// view for the structure a neighbour vote needs.
					graphLabel: (args, next) => {
						const subjectSource = bridgeDeclaration.subjectSource;
						const labelledNodeList = args.subjectNodeList.filter((oneNode) => oneNode.labels.indexOf(subjectSource.label) !== -1);
						if (labelledNodeList.length === 0) {
							next(refuse.byName({ moduleName, what: `subjectSource names label '${subjectSource.label}' and the source standard '${sourceStandardName}' carries ZERO nodes with it`, where: 'an empty subject population is refused by name, never frozen green (BG-EMPTY)' }).message);
							return;
						}
						const labelledByStableId = labelledNodeList.reduce((soFar, oneNode) => ({ ...soFar, [oneNode.stableId]: oneNode }), {});
						let inScopeNodeList = labelledNodeList;
						// the scope file is read by the reader replay shares (readScopeFile), so the digest frozen here is the digest replay recomputes
						const scopeRead = readScopeFile();
						if (scopeRead.error) {
							next(scopeRead.error);
							return;
						}
						const scopeDigest = scopeRead.scopeDigest;
						if (scopeRead.scopeStableIdList !== null) {
							// EVERY named id must be a node carrying the label. A scope naming something that is not there is a
							// scope that has drifted from its graph, and silently running the intersection would report a smaller
							// population as a complete one — the same shape of lie as a gate that shrinks (RULING BR3-6).
							const absentList = scopeRead.scopeStableIdList.filter((oneId) => labelledByStableId[oneId] === undefined);
							if (absentList.length > 0) {
								next(refuse.byName({ moduleName, what: `the scope list names ${absentList.length} stableId(s) that are not '${subjectSource.label}' nodes in this graph (sample: ${absentList.slice(0, 3).join(' | ')})`, where: 'the scope and the graph disagree; re-derive the scope against THIS graph or fix the forge — never silently intersect' }).message);
								return;
							}
							const scopeSet = new Set(scopeRead.scopeStableIdList);
							inScopeNodeList = labelledNodeList.filter((oneNode) => scopeSet.has(oneNode.stableId));
						}
						const sortedNodeList = inScopeNodeList.slice().sort((leftNode, rightNode) => compareStrings(leftNode.stableId, rightNode.stableId));
						const windowed = sourceWindowLib.applySourceSelection(sortedNodeList.map((oneNode) => ({ stableId: oneNode.stableId, node: oneNode })), { limit: spec.config.limit, offset: spec.config.offset, subjectStableIdList: spec.config.subjectStableIdList });
						if (windowed.error) {
							next(`${moduleName}: ${windowed.error}`);
							return;
						}
						if (windowed.window) {
							say(sourceWindowLib.describeWindow(windowed.window));
						}
						if (windowed.namedSet) {
							say(sourceWindowLib.describeNamedSet(windowed.namedSet));
						}
						const windowedNodeList = windowed.sourceNodes.map((oneEntry) => oneEntry.node);
						// one node = one subject = one leaf, with NO asserting subject: nothing asserted it, which is exactly
						// what a derived mapping means. The census weights an empty assertingSubjectList as 1 (census.js).
						const leafList = windowedNodeList.map((oneNode) => ({ subjectKey: oneNode.stableId, subjectStableId: oneNode.stableId, assertingSubjectList: [], assertionList: [] }));
						// WHICH reads and indexes retrieval needs is a member of the DECLARED method's row
						// (candidateRetrievalMethodRegistry.js): read ONCE per run here, used per subject in STEP 6.
						const retrievalDeclaration = bridgeDeclaration.candidateRetrieval;
						const methodLookup = candidateRetrievalMethodRegistryLib.methodRowFor(retrievalDeclaration);
						if (methodLookup.error) {
							next(methodLookup.error.message);
							return;
						}
						const retrievalMethodRow = methodLookup.methodRow;
						const retrievalContext = { retrievalView: args.reader.forRetrieval(), evidenceView: args.reader.forEvidence(), retrievalDeclaration, hubName: args.hubName, sourceStandardName, subjectLabel: subjectSource.label, subjectNodeList: args.subjectNodeList, windowedNodeList };
						retrievalMethodRow.prepareRetrieval(retrievalContext, (prepareError, retrievalState) => {
							if (prepareError) {
								next(prepareError);
								return;
							}
							report.subjectNodeReport = { subjectCount: leafList.length, resolved: leafList.length, refused: 0, leaves: leafList.length, manyToOneSubjectCount: 0, collisions: 0, hookCallCount: 0 };
							const settingsText = retrievalMethodRow.settingsPairListFor(retrievalDeclaration).map(([settingLabel, settingValue]) => `${settingLabel} ${settingValue}`).join(' ');
							say(`subjects: ${leafList.length} '${subjectSource.label}' node(s) in scope (of ${labelledNodeList.length} labelled); retrieval index ${retrievalState.hubVectorIndex.recordCount} card(s) × ${retrievalState.hubVectorIndex.dimension}d (${retrievalState.hubVectorIndex.embeddingModelVersion}); ${settingsText}`);
							next('', { ...args, subjectGroupList: leafList, leafList, sourceGapList: [], subjectCollisionList: [], manyToOneSubjectCount: 0, windowMark, retrievalMethodRow, retrievalState, scopeDigest, labelledSubjectCount: labelledNodeList.length, inScopeSubjectCount: inScopeNodeList.length });
						});
					},
				});
				taskList.push((args, next) => subjectGroupProducerByKind[acquisitionRow.subjectGroupProducerKind](args, next));

				// STEP 5a — MATERIALISATION FAN-OUT (materialisationFanout.js; phase B4a, 2026-09-28). Declared, the instance
				// edge is read ONCE and each subject leaf carries instanceStableIdList, the instances its answer is for (B4b writes
				// one edge per instance); a subject with none is refused by name. Undeclared, the leaves pass through.
				taskList.push((args, next) => {
					const fanoutDeclaration = bridgeDeclaration.materialisationFanout;
					if (fanoutDeclaration === undefined) {
						next('', args);
						return;
					}
					materialisationFanoutLib.MATERIALISATION_FANOUT_KIND_REGISTRY[fanoutDeclaration.kind].readInstanceStableIdListBySubject({ fanoutDeclaration, evidenceView: args.reader.forEvidence() }, (readError, instanceStableIdListBySubject) => {
						if (readError) {
							next(`${moduleName}: materialisationFanout instance edges: ${readError}`);
							return;
						}
						const fannedOut = materialisationFanoutLib.fannedOutLeafList({ leafList: args.leafList, fanoutDeclaration, instanceStableIdListBySubject });
						if (fannedOut.error) {
							next(fannedOut.error.message);
							return;
						}
						say(`materialisation fan-out: ${args.leafList.length} subject(s) stand for ${fannedOut.instanceCount} '${fanoutDeclaration.edgeType}' instance(s)`);
						next('', { ...args, leafList: fannedOut.leafList });
					});
				});

				// STEP 5a' — JUDGMENT PARTITION (judgmentPartition.js; phase B4p, 2026-09-28). Declared, each fanned-out leaf
				// becomes one leaf per partition of its instances, each carrying its label and its share of the instance list,
				// and each is judged once. The window and the named set have already chosen the SUBJECTS. Undeclared, the leaves
				// pass through.
				taskList.push((args, next) => {
					const partitionDeclaration = bridgeDeclaration.judgmentPartition;
					if (partitionDeclaration === undefined) {
						next('', args);
						return;
					}
					// read by the reader replay shares (readPartitionLabels): the declared-sha256 check runs on both paths
					const partitionFile = readPartitionLabels();
					if (partitionFile.error) {
						next(partitionFile.error);
						return;
					}
					const partitionFilePath = partitionFile.partitionFilePath;
					const partitioned = judgmentPartitionLib.partitionLeafList({ leafList: args.leafList, partitionDeclaration, labelByObjectName: partitionFile.labelByObjectName, subjectNodeByStableId: args.subjectNodeByStableId });
					if (partitioned.error) {
						next(partitioned.error.message);
						return;
					}
					say(`judgment partition: ${args.leafList.length} subject(s) → ${partitioned.unitCount} judgment unit(s) (${partitioned.unpartitionedSubjectCount} unpartitioned by rule), ${partitionFile.labelByObjectName.size} object(s) in ${partitionFilePath}`);
					next('', { ...args, leafList: partitioned.leafList });
				});

				// STEP 5b — the HUB-owned remodel table, by REFERENCE (RULING P11, D-S5): forges/<hubToken>/bridgeData/
				// <remodelTableRef>.json keyed hubName@hubVersion, read as data (never required as code), digested into
				// the header; a declared ref with no table, or a table without this hub@version, is refused by name
				taskList.push((args, next) => {
					// the bytes and their digest come from the reader replay shares (readRemodelTableBytes)
					const remodelRead = readRemodelTableBytes();
					if (remodelRead.error) {
						next(remodelRead.error);
						return;
					}
					if (remodelRead.tablePath === null) {
						next('', { ...args, remodelTable: null, remodelTableDigest: null });
						return;
					}
					const tablePath = remodelRead.tablePath;
					const tableBytes = remodelRead.tableBytes;
					const parsedTable = decisionBlockLib.parseJsonText(tableBytes.toString('utf8'));
					if (parsedTable.error || !isPlainObject(parsedTable.value)) {
						next(refuse.byName({ moduleName, what: `remodel table ${tablePath} is not a JSON object (${parsedTable.error || 'not an object'})`, where: 'keyed hubName@hubVersion → rawCanonicalKey → tuple' }).message);
						return;
					}
					const remodelTable = parsedTable.value;
					const tableKey = `${args.hubName}@${hubVersion}`;
					if (!isPlainObject(remodelTable[tableKey])) {
						next(refuse.byName({ moduleName, what: `remodel table ${tablePath} carries no entry for ${tableKey} (keys: ${Object.keys(remodelTable).join(', ')})`, where: 'the table is keyed hubName@hubVersion' }).message);
						return;
					}
					next('', { ...args, remodelTable, remodelTableDigest: remodelRead.remodelTableDigest });
				});

				// STEP 6 — CANDIDATE POOLS + classification → decision records. Which producer builds the pool is a
				// member of the acquisition row, exactly as the subject producer is. A key-filtered pool is assembled
				// from the canonicalKey multimap; a retrieved pool is assembled by the declared retrieval method's row. Both
				// hand STEP 7 the SAME two outputs, so the judge, the freeze, the materialiser and the census below are
				// shared byte-for-byte between the two bases.
				// ⟪zeroBacklog lane C option A; hubGeneration phase 0⟫ identityScopeSplit — the scope rule BOTH identity pools share: each distinct raw key the
				// walk named goes through the declaration's declaredTargetRuleList, FIRST match wins. No rule matches: OUT OF THE HUB'S SCOPE (the key
				// is not this hub's term; its assertions leave the run, counted). A rule matches: the nodes it names (indexedCardListFor maps one
				// resolved id to its pool objects) are indexed under the raw key, so a key that names none is an orphan. Pure; reads nothing else.
				const identityScopeSplit = ({ leafList, targetIndex, indexedCardListFor }) => {
					const rawTargetList = Array.from(new Set(leafList.reduce((soFar, oneLeaf) => soFar.concat(oneLeaf.assertionList.reduce((leafSoFar, oneAssertion) => leafSoFar.concat(oneAssertion.targetKeyList), [])), []))).sort(compareStrings);
					const outOfScopeRawTargetSet = new Set();
					const indexedCardList = [];
					rawTargetList.forEach((rawTarget) => {
						const resolved = declaredTargetResolutionLib.resolveDeclaredTarget({ ruleList: bridgeDeclaration.declaredTargetRuleList, rawTarget, targetIndex });
						if (resolved.ruleIndex === -1) {
							outOfScopeRawTargetSet.add(rawTarget);
							return;
						}
						resolved.stableIdList.forEach((resolvedStableId) => indexedCardListFor(resolvedStableId).forEach((oneCard) => indexedCardList.push({ ...oneCard, declaredTarget: rawTarget })));
					});
					const inScopeLeafList = leafList
						.map((oneLeaf) => ({ ...oneLeaf, assertionList: oneLeaf.assertionList.map((oneAssertion) => ({ ...oneAssertion, targetKeyList: oneAssertion.targetKeyList.filter((rawTarget) => !outOfScopeRawTargetSet.has(rawTarget)) })).filter((oneAssertion) => oneAssertion.targetKeyList.length > 0) }))
						.filter((oneLeaf) => oneLeaf.assertionList.length > 0);
					const outOfHubScopeList = Array.from(outOfScopeRawTargetSet).sort(compareStrings).map((rawTarget) => ({
						rawTarget,
						subjectCount: leafList.filter((oneLeaf) => oneLeaf.assertionList.some((oneAssertion) => oneAssertion.targetKeyList.indexOf(rawTarget) !== -1)).length,
					}));
					return { rawTargetList, outOfScopeRawTargetSet, indexedCardList, inScopeLeafList, outOfHubScopeList, subjectLeftCount: leafList.length - inScopeLeafList.length };
				};
				// identityPoolFrom — the shared tail: the out-of-scope list into the run report, the indexed nodes keyed by raw key, the keyed pool
				const identityPoolFrom = ({ args, scoped, contentionTier }, next) => {
					report.outOfHubScopeList = scoped.outOfHubScopeList;
					const cardListByCanonicalKey = classificationLib.makeCardListByJoinField({ cardList: scoped.indexedCardList, joinFieldName: 'declaredTarget' });
					const contention = censusLib.contentionCensus({ cardListByCanonicalKey, tier: contentionTier });
					say(`declared identity: ${scoped.rawTargetList.length} distinct subject key(s); ${scoped.rawTargetList.length - scoped.outOfScopeRawTargetSet.size} in the hub's scope by its ${bridgeDeclaration.declaredTargetRuleList.length} rule(s), ${scoped.outOfScopeRawTargetSet.size} out of scope (${scoped.subjectLeftCount} subject(s) leave the run)`);
					poolProducerByKind.canonicalKeyIndex({ ...args, leafList: scoped.inScopeLeafList, cardListByCanonicalKey, contention }, (poolError, pooled) => (poolError ? next(poolError) : next('', { ...pooled, contention })));
				};
				const poolProducerByKind = Object.freeze({
					canonicalKeyIndex: (args, next) => {
					const remodelTable = args.remodelTable;
					const decisionRecordList = [];
					const judgedTaskList = [];
					let buildFault = null;
					args.leafList.forEach((oneLeaf) => {
						if (buildFault) {
							return;
						}
						// distinct targets of the leaf, each with its remodel + supplied tuple, and the rows naming it
						const targetByKey = {};
						const targetOrder = [];
						oneLeaf.assertionList.forEach((oneAssertion) => {
							oneAssertion.targetKeyList.forEach((oneCanonicalKey) => {
								const remodelled = subjectGroupingLib.applyRemodel({ target: { canonicalKey: oneCanonicalKey, ...oneAssertion.suppliedTupleFields }, remodelTable, hubName: args.hubName, hubVersion: String(hubVersion), classSideRemodelTable: bridgeDeclaration.classSideRemodelTable });
								const targetKey = canonicalJson(remodelled.target);
								if (targetByKey[targetKey] === undefined) {
									targetByKey[targetKey] = { targetKey, target: remodelled.target, rawCanonicalKey: oneCanonicalKey, remodelApplied: remodelled.remodelApplied, sourceDomainSuperseded: remodelled.sourceDomainSuperseded, assertionList: [], valueTier: false, lossyEcho: false };
									targetOrder.push(targetKey);
								}
								targetByKey[targetKey].assertionList.push(oneAssertion);
								targetByKey[targetKey].valueTier = targetByKey[targetKey].valueTier || oneAssertion.valueTier;
								targetByKey[targetKey].lossyEcho = targetByKey[targetKey].lossyEcho || oneAssertion.lossyEcho;
							});
						});
						const dispositionList = oneLeaf.assertionList.map((oneAssertion) => oneAssertion.labelRow.disposition);
						const allPredicate = dispositionList.every((oneDisposition) => oneDisposition === 'predicate');
						const anyLossyEcho = oneLeaf.assertionList.some((oneAssertion) => oneAssertion.lossyEcho);
						// union grouping: a lossy echo (one row, several ids) or MIXED / all-tentative labels over several
						// targets → ONE (subject, union-target) record; all-predicate rows → N per-target records
						const nonValueTargetKeyList = targetOrder.filter((oneKey) => !targetByKey[oneKey].valueTier);
						const unionAll = nonValueTargetKeyList.length > 1 && (!allPredicate || anyLossyEcho);
						const groupList = unionAll ? [nonValueTargetKeyList] : nonValueTargetKeyList.map((oneKey) => [oneKey]);
						// value-tier targets: refused and counted, never grouped
						targetOrder
							.filter((oneKey) => targetByKey[oneKey].valueTier)
							.forEach((oneKey) => {
								const oneTarget = targetByKey[oneKey];
								decisionRecordList.push({ subjectStableId: oneLeaf.subjectStableId, assertingSubjectList: oneLeaf.assertingSubjectList, targetKey: oneKey, targetCanonicalKeyList: [oneTarget.target.canonicalKey], classification: 'valueTierRefused', resolution: null, objectStableId: null, predicate: null, rawForm: oneTarget.assertionList.map((oneAssertion) => oneAssertion.rawTargetList.map((oneRaw) => String(oneRaw.rawValue))), attestationChannelList: oneTarget.assertionList.map((oneAssertion) => `${oneAssertion.sourceLocator.channelKey}:${oneAssertion.sourceLocator.rowNumber !== undefined ? oneAssertion.sourceLocator.rowNumber : oneAssertion.sourceLocator.stableId}`).sort() });
							});
						groupList.forEach((oneGroupKeyList) => {
							if (buildFault) {
								return;
							}
							const groupTargetList = oneGroupKeyList.map((oneKey) => targetByKey[oneKey]);
							const groupAssertionList = Array.from(new Set(groupTargetList.reduce((soFar, oneTarget) => soFar.concat(oneTarget.assertionList), [])));
							const groupDispositionList = groupAssertionList.map((oneAssertion) => oneAssertion.labelRow.disposition);
							const allLabelsTentative = groupDispositionList.every((oneDisposition) => oneDisposition === 'tentative');
							const allLabelsPredicate = groupDispositionList.every((oneDisposition) => oneDisposition === 'predicate');
							const labelsMixed = !allLabelsTentative && !allLabelsPredicate;
							// key pools and filtered pools, per target then unioned; seat reasons per card
							let keyPoolCardList = [];
							let filteredCardList = [];
							const seatReasonByStableId = {};
							const mismatchByField = {};
							groupTargetList.forEach((oneTarget) => {
								const keyPool = args.cardListByCanonicalKey.get(oneTarget.target.canonicalKey);
								const suppliedTupleFields = { ...oneTarget.target };
								const filtered = classificationLib.filterPoolByTuple({ keyPool, suppliedTupleFields });
								keyPool.forEach((oneCard) => {
									if (!keyPoolCardList.some((soFarCard) => soFarCard.stableId === oneCard.stableId)) {
										keyPoolCardList.push(oneCard);
									}
								});
								filtered.filteredPool.forEach((oneCard) => {
									if (!filteredCardList.some((soFarCard) => soFarCard.stableId === oneCard.stableId)) {
										filteredCardList.push(oneCard);
									}
									seatReasonByStableId[oneCard.stableId] = filtered.filterFieldList.length ? 'filteredOnKeyAndTuple' : 'filteredOnKey';
								});
								Object.keys(filtered.mismatchByField).forEach((oneField) => {
									mismatchByField[oneField] = { suppliedValue: suppliedTupleFields[oneField], eliminated: filtered.mismatchByField[oneField] };
								});
							});
							keyPoolCardList = classificationLib.sortByStableId(keyPoolCardList);
							filteredCardList = classificationLib.sortByStableId(filteredCardList);
							const context = { subjectUnresolvable: false, subjectCollision: false, valueTier: false, allLabelsTentative, allLabelsPredicate, labelsMixed, keyPoolSize: keyPoolCardList.length, filteredPoolSize: filteredCardList.length };
							const classified = classificationLib.classifyTarget(context);
							if (classified.error) {
								buildFault = classified.error;
								return;
							}
							const attestationChannelList = groupAssertionList.map((oneAssertion) => `${oneAssertion.sourceLocator.channelKey}:${oneAssertion.sourceLocator.rowNumber !== undefined ? oneAssertion.sourceLocator.rowNumber : oneAssertion.sourceLocator.stableId}`).sort();
							const targetKey = oneGroupKeyList.length === 1 ? oneGroupKeyList[0] : `union:${oneGroupKeyList.slice().sort().join('|')}`;
							const baseRecord = {
								subjectStableId: oneLeaf.subjectStableId,
								assertingSubjectList: oneLeaf.assertingSubjectList,
								targetKey,
								targetCanonicalKeyList: groupTargetList.map((oneTarget) => oneTarget.target.canonicalKey).sort(),
								suppliedTupleByTarget: groupTargetList.reduce((soFar, oneTarget) => ({ ...soFar, [oneTarget.target.canonicalKey]: oneTarget.target }), {}),
								remodelApplied: groupTargetList.map((oneTarget) => oneTarget.remodelApplied).find((oneRemodel) => oneRemodel !== null) || null,
								sourceDomainSuperseded: groupTargetList.map((oneTarget) => oneTarget.sourceDomainSuperseded).find((oneSuperseded) => oneSuperseded !== null) || null,
								sourceLabelList: Array.from(new Set(groupAssertionList.map((oneAssertion) => oneAssertion.labelRow.sourceLabel === null ? '(channelAssertion)' : oneAssertion.labelRow.sourceLabel))).sort(),
								attestationChannelList,
								keyPoolStableIdList: keyPoolCardList.map((oneCard) => oneCard.stableId),
								filteredPoolStableIdList: filteredCardList.map((oneCard) => oneCard.stableId),
								classification: classified.classification,
								judgedReason: classified.reason,
								lossyEcho: groupTargetList.some((oneTarget) => oneTarget.lossyEcho),
							};
							if (classified.classification === 'orphan') {
								decisionRecordList.push({ ...baseRecord, resolution: null, objectStableId: null, predicate: null, reason: baseRecord.remodelApplied ? 'remodelTargetAbsent' : 'noCardUnderKey' });
								return;
							}
							if (classified.classification === 'specified') {
								const predicateSet = new Set(groupAssertionList.map((oneAssertion) => oneAssertion.labelRow.predicate));
								if (predicateSet.size > 1) {
									buildFault = refuse.byName({ moduleName, what: `subject ${oneLeaf.subjectStableId} → ${filteredCardList[0].stableId} is asserted with TWO predicates (${Array.from(predicateSet).sort().join(', ')}) by rows ${attestationChannelList.join(', ')}`, where: 'ONE edge per (subject, predicate, object); a pair with two predicates is refused at freeze (BG-EDGE-UNIQUE b)' });
									return;
								}
								const oneRow = groupAssertionList.slice().sort((leftAssertion, rightAssertion) => compareStrings(locatorTextFor(leftAssertion), locatorTextFor(rightAssertion)))[0].labelRow;
								decisionRecordList.push({ ...baseRecord, resolution: 'specified', objectStableId: filteredCardList[0].stableId, predicate: oneRow.predicate, predicateAssertedBy: oneRow.predicateAssertedBy, sourceLabel: oneRow.sourceLabel, mappingMethod: 'semapv:ManualMappingCuration' });
								return;
							}
							// judged: the pool is the filtered pool, or the KEY pool on a source-side mismatch (BR-062)
							const pool = classified.reason === 'sourceSideMismatch' ? keyPoolCardList : filteredCardList;
							const seatReason = classified.reason === 'sourceSideMismatch' ? 'keyPoolOnSourceSideMismatch' : null;
							judgedTaskList.push({
								baseRecord: {
									...baseRecord,
									resolution: 'judged',
									mappingMethod: 'semapv:CompositeMatching',
									sourceSideMismatch: classified.reason === 'sourceSideMismatch' ? { mismatchByField, survivingCandidateCount: keyPoolCardList.length } : null,
								},
								pool,
								seatReason,
								seatReasonByStableId,
								groupAssertionList,
							});
						});
					});
					if (buildFault) {
						next(buildFault.message);
						return;
					}
					say(`classified: ${decisionRecordList.length} settled record(s) (specified/orphan/valueTier), ${judgedTaskList.length} to judge`);
					next('', { ...args, decisionRecordList, judgedTaskList });
					},
					// vectorRetrieval — one subject, one pool, one judged task. There is no target grouping, no union and
					// no remodel: those exist to reconcile several document rows naming one subject, and a derived subject
					// has no rows. The METHOD ROW decides the seats and names the trace (the cosineTopK-v1 rank and cosine; the
					// embedTextVote-v1 votes, paths, cardTextCosine and neighbour trace); the trace is recorded on the record as
					// forensics and never rendered — the pool reaches the judge sorted by stableId, which is what makes the order neutral.
					// ⟪ctdlHub P6⟫ termIriIndex — the keyed pool over the TERM cards STEP 1b indexed by termIri: the same classification
					// as canonicalKeyIndex, record for record (specified on one card, orphan on none), so nothing about it is new but the index.
					// ⟪zeroBacklog lane C, 2026-10-22; option A⟫ the HUB'S RULES decide scope and key form. Each distinct raw key the walk named
					// (the subject's term as its source writes it) goes through the declaration's declaredTargetRuleList, FIRST match wins:
					//   no rule matches        OUT OF THE HUB'S SCOPE: the key is not this hub's term; its assertions leave the run, counted
					//                          and listed in the run report's counts.outOfHubScopeList, never an orphan record
					//   a rule matches         the filled template is the termIri looked up; the term cards under it are indexed under the
					//                          raw key, so a key with no card is an ORPHAN (noCardUnderKey) and two cards are refused
					// The term cards ARE the rule's target index (recordByStableId keyed by termIri): resolveDeclaredTarget is reused as is.
					termIriIndex: (args, next) => {
						// built in one pass: a hub's term tier runs to tens of thousands of cards, and a spread per card would be quadratic
						const termIriTargetIndex = { recordByStableId: Object.fromEntries(args.cardList.map((oneCard) => [oneCard[acquisitionRow.targetKeyTupleField], oneCard])), memberStableIdListByContainerAndEdgeType: {} };
						const scoped = identityScopeSplit({ leafList: args.leafList, targetIndex: termIriTargetIndex, indexedCardListFor: (termIri) => args.cardListByCanonicalKey.get(termIri) });
						identityPoolFrom({ args, scoped, contentionTier: graphSeamRulesLib.TERM_REFERENCE_TIER }, next);
					},
					// ⟪hubGeneration phase 0⟫ identityTargetIndex — declared identity onto the FORGED node: termIriIndex's scope rule over the target
					// standard's BASE nodes (STEP 1's declared read). A key no rule matches is out of the hub's scope, counted; a matched key
					// whose filled template names no base node is an orphan record; a resolved key is indexed under the raw key.
					identityTargetIndex: (args, next) => {
						const scoped = identityScopeSplit({ leafList: args.leafList, targetIndex: args.declaredTargetIndex, indexedCardListFor: (baseStableId) => [args.cardByStableId[baseStableId]] });
						identityPoolFrom({ args, scoped, contentionTier: 'baseNode' }, next);
					},
					// ⟪ctdlHub P6⟫ declaredTargetIndex — each distinct raw target the walk named is resolved ONCE by the plugin's declared
					// rules (declaredTargetResolution.js) against the target standard's base nodes, and the resolved nodes are indexed
					// under that raw target; the keyed pool then classifies exactly as canonicalKeyIndex does. A raw target that resolves
					// to nothing is an orphan record (named in the frozen block), and it is also named here with the rule that failed.
					declaredTargetIndex: (args, next) => {
						const rawTargetList = Array.from(new Set(args.leafList.reduce((soFar, oneLeaf) => soFar.concat(oneLeaf.assertionList.reduce((leafSoFar, oneAssertion) => leafSoFar.concat(oneAssertion.targetKeyList), [])), []))).sort(compareStrings);
						const indexedCardList = [];
						const unresolvedList = [];
						rawTargetList.forEach((rawTarget) => {
							const resolved = declaredTargetResolutionLib.resolveDeclaredTarget({ ruleList: bridgeDeclaration.declaredTargetRuleList, rawTarget, targetIndex: args.declaredTargetIndex });
							if (resolved.stableIdList.length === 0) {
								unresolvedList.push({ rawTarget, reason: resolved.ruleIndex === -1 ? 'noDeclaredRuleMatches' : `rule ${resolved.ruleIndex} (${bridgeDeclaration.declaredTargetRuleList[resolved.ruleIndex].ruleKind}) names no base node` });
								return;
							}
							resolved.stableIdList.forEach((oneStableId) => indexedCardList.push({ ...args.cardByStableId[oneStableId], declaredTarget: rawTarget }));
						});
						const cardListByCanonicalKey = classificationLib.makeCardListByJoinField({ cardList: indexedCardList, joinFieldName: 'declaredTarget' });
						const contention = censusLib.contentionCensus({ cardListByCanonicalKey, tier: 'baseNode' });
						report.declaredTargetUnresolvedList = unresolvedList;
						say(`declared targets: ${rawTargetList.length} distinct; resolved ${rawTargetList.length - unresolvedList.length} / ${rawTargetList.length}; unresolved ${unresolvedList.length}${unresolvedList.length ? `: ${unresolvedList.map((oneUnresolved) => `${oneUnresolved.rawTarget} (${oneUnresolved.reason})`).join('; ')}` : ''}`);
						poolProducerByKind.canonicalKeyIndex({ ...args, cardListByCanonicalKey, contention }, (poolError, pooled) => (poolError ? next(poolError) : next('', { ...pooled, contention })));
					},
					vectorRetrieval: (args, next) => {
						const retrievalDeclaration = bridgeDeclaration.candidateRetrieval;
						const { retrievalMethodRow, retrievalState } = args;
						const attestationChannelList = [`retrieval:${bridgeDeclaration.subjectSource.label}`];
						const mappingMethod = retrievalMethodRow.mappingMethodFor({ retrievalState });
						const decisionRecordList = [];
						const judgedTaskList = [];
						let buildFault = null;
						args.leafList.forEach((oneLeaf) => {
							if (buildFault) {
								return;
							}
							// the DECLARED method's pool for this subject, in RANK order, with its trace fields, checked against its row's shape (candidateRetrievalMethodRegistry.poolForSubjectChecked)
							const pooled = candidateRetrievalMethodRegistryLib.poolForSubjectChecked({ methodRow: retrievalMethodRow, retrievalState, retrievalDeclaration, subjectStableId: oneLeaf.subjectStableId, hubName: args.hubName });
							if (pooled.error) {
								buildFault = pooled.error;
								return;
							}
							const missingSeatStableId = pooled.seatStableIdList.find((oneSeatStableId) => args.cardByStableId[oneSeatStableId] === undefined);
							if (missingSeatStableId !== undefined) {
								buildFault = refuse.byName({ moduleName, what: `retrieval named card ${missingSeatStableId}, which is not in the card index read this run`, where: 'the vector view and the card view must describe the SAME population; a card with a vector and no card row is a forge defect' });
								return;
							}
							const poolCardList = classificationLib.sortByStableId(pooled.seatStableIdList.map((oneSeatStableId) => args.cardByStableId[oneSeatStableId]));
							const classified = classificationLib.classifyTarget({ poolOrigin: 'retrieval', filteredPoolSize: poolCardList.length, keyPoolSize: 0, subjectUnresolvable: false, subjectCollision: false, valueTier: false, allLabelsTentative: false, allLabelsPredicate: false, labelsMixed: false });
							if (classified.error) {
								buildFault = classified.error;
								return;
							}
							const baseRecord = {
								subjectStableId: oneLeaf.subjectStableId,
								assertingSubjectList: [],
								// a labelled judgment unit is one of several for its subject, so its label joins the targetKey,
								// which is what orders two records of one subject in the frozen text (decisionBlock.compareRecords)
								targetKey: typeof oneLeaf.judgmentPartitionLabel === 'string' ? `retrieval:${oneLeaf.subjectStableId}#partition:${oneLeaf.judgmentPartitionLabel}` : `retrieval:${oneLeaf.subjectStableId}`,
								targetCanonicalKeyList: [],
								suppliedTupleByTarget: {},
								remodelApplied: null,
								sourceDomainSuperseded: null,
								sourceLabelList: [],
								attestationChannelList,
								keyPoolStableIdList: [],
								filteredPoolStableIdList: poolCardList.map((oneCard) => oneCard.stableId),
								// the retrieval trace, in RANK order, under the field names its method row gives it: retrievalSeatList for
								// cosineTopK-v1; retrievalVoteList and neighbourTrace for embedTextVote-v1. Forensics inside the frozen text —
								// what makes recall@K measurable from the block alone — and never rendered: the pool above is sorted by stableId.
								...pooled.recordTraceByFieldName,
								classification: classified.classification,
								judgedReason: classified.reason,
								lossyEcho: false,
								// the instances the answer is for, only when the run declares fan-out; the partition label, only when it
								// declares a partition
								...(oneLeaf.instanceStableIdList === undefined ? {} : { instanceStableIdList: oneLeaf.instanceStableIdList }),
								...(oneLeaf.judgmentPartitionLabel === undefined ? {} : { judgmentPartitionLabel: oneLeaf.judgmentPartitionLabel }),
							};
							if (classified.classification === 'orphan') {
								decisionRecordList.push({ ...baseRecord, resolution: null, objectStableId: null, predicate: null, reason: classified.reason });
								return;
							}
							judgedTaskList.push({
								baseRecord: { ...baseRecord, resolution: 'judged', mappingMethod, sourceSideMismatch: null },
								pool: poolCardList,
								seatReason: 'retrieval',
								seatReasonByStableId: {},
								groupAssertionList: [],
							});
						});
						if (buildFault) {
							next(buildFault.message);
							return;
						}
						const settingsText = retrievalMethodRow.settingsPairListFor(retrievalDeclaration).map(([settingLabel, settingValue]) => `${settingLabel} ${settingValue}`).join(', ');
						say(`retrieved: ${judgedTaskList.length} subject(s) with a pool, ${decisionRecordList.length} with none (noCandidate) — ${settingsText}`);
						next('', { ...args, decisionRecordList, judgedTaskList });
					},
				});
				taskList.push((args, next) => poolProducerByKind[acquisitionRow.poolProducerKind](args, next));

				// STEP 6b — the prompt identifier scan (promptIdentifierScan.js; SPEC §9 A19), compiled ONCE, before any subject
				// is judged. Undeclared, compiledPromptScan is null and STEP 7 is exactly what it was.
				taskList.push((args, next) => {
					const scanDeclaration = bridgeDeclaration.promptIdentifierScan;
					if (scanDeclaration === undefined) {
						next('', { ...args, compiledPromptScan: null });
						return;
					}
					const identifierList = scanDeclaration.identifierListPath === null ? null : promptIdentifierScanLib.readIdentifierList({ filePath: promptIdentifierScanLib.identifierListFilePathFor({ identifierListPath: scanDeclaration.identifierListPath, forgesDirPath: registry.forgesDirPath, standardKey: bridgeDeclaration.standardKey }) });
					const { compiledScan } = promptIdentifierScanLib.compileScan({ scanDeclaration, identifierList });
					say(`prompt identifier scan: ${compiledScan.compiledPatternList.map((onePattern) => onePattern.patternName).join(', ')}${identifierList === null ? '' : ` (${identifierList.length} listed identifier(s))`} over the system prompt, user prompt, tool text, the split question (Jev) and any re-ask prompt; one hit refuses the run`);
					next('', { ...args, compiledPromptScan: compiledScan });
				});

				// STEP 7 — the JUDGE (bounded runner, index-collecting); the debug double is the only judge in B2
				taskList.push((args, next) => {
					// ⟪ctdlHub P6⟫ a basis whose row admits no judgment (the declared bases: the source NAMED the target) refuses a
					// judged task by name rather than asking anyone: zero judge calls is that basis's contract, not a hope
					if (acquisitionRow.admitsJudgment === false && args.judgedTaskList.length > 0) {
						const firstJudged = args.judgedTaskList[0];
						next(refuse.byName({ moduleName, what: `matchBasis '${bridgeDeclaration.matchBasis}' produced ${args.judgedTaskList.length} judged task(s) (first: subject ${firstJudged.baseRecord.subjectStableId}, target ${firstJudged.baseRecord.targetKey}, pool of ${firstJudged.pool.length})`, where: 'a declared basis judges nothing (admitsJudgment false): a target resolving to several objects is a rule or source defect to fix, never a question for a judge' }).message);
						return;
					}
					if (args.judgedTaskList.length === 0) {
						// ⟪F-4, Build 3⟫ an approval for a bridge that judges nothing names a count it cannot meet: refused, never ignored
						const unusedApproval = staleHitApprovalCountFor({ inferenceConfig: spec.inferenceConfig, bridgeName: bridgeDeclaration.bridgeName });
						if (unusedApproval.error || unusedApproval.count !== null) {
							next(unusedApproval.error || refuse.byName({ moduleName, what: `--approveStaleHitReask approves ${unusedApproval.count} stale hit(s) for bridge ${bridgeDeclaration.bridgeName}, but it has no judged subject`, where: 'an approval names the exact count it approves; one that cannot be used is refused' }).message);
							return;
						}
						next('', { ...args, judgedRecordList: [], judgeKind: RUN_KIND_NONE });
						return;
					}
					if (!judgeClient || typeof judgeClient.rerank !== 'function') {
						const firstJudged = args.judgedTaskList[0];
						next(refuse.byName({ moduleName, what: `a judged decision is needed for subject ${firstJudged.baseRecord.subjectStableId} (${firstJudged.baseRecord.targetKey}) and inferenceConfig.llmClient is absent`, where: 'a re-judge with judged subjects needs the real client or the debug judge (build.js resolveInferenceConfig); a specified-only run needs no judge' }).message);
						return;
					}
					// ⟪JOB 1, 2026-09-07, ruled by DAWN_TOWER⟫ the REAL arm stopped prepending a hard-coded provider
					// name: since the split, judgeClient.model IS the namespaced identity ('anthropic:claude-opus-4-8'),
					// so 'anthropic:' + that would have read 'anthropic:anthropic:claude-opus-4-8' in a FROZEN block
					// header. JOB 1 left the DEBUG arm alone and handed the unification to JOB 4.
					//
					// ⟪JOB 4, 2026-09-07⟫ THE TERNARY IS GONE AND THAT IS THE POINT OF THE WHOLE ORDER. What stood
					// here asked WHICH PROVIDER THE FRAMEWORK WAS HOLDING and built the identity two different ways
					// depending on the answer — a switch on provider type, in the one place the registry order says
					// there must never be one. It is now the single expression `judgeClient.model`, which every
					// provider supplies because JUDGE_PROVIDER_SHAPE requires it.
					//
					// THIS EDIT IS BYTE-PRESERVING FOR BOTH ARMS, which is the only reason it is safe to make.
					// The real arm already read judgeClient.model. The debug arm read `debug:${ruleName}`, and
					// debugJudge's identity was changed IN THE SAME COMMIT to be exactly that — 'debug:<rule>' —
					// so the string a frozen block header carries does not move for either provider.
					// test-bgProducer's conjunct a_generationEndsInDebugMarkAndJudgeKind asserts
					// `judgeKind === 'debug:digest'`; it is UNCHANGED and passing, and it is
					// the proof: it is the one assertion that would fail if this unification had shifted the value.
					const judgeKind = judgeClient.model;
					const budget = { maxJudgmentCount, judgmentCountSoFar: 0 };
					const evidenceView = args.reader.forEvidence();
					// the key is PRESENT iff the hook is declared (contract, RULING BR4); with the hook off there is no guidance to render
					const globalGuidanceList = bridgeDeclaration.evidenceHooksDeclared.globalGuidance ? bridgeDeclaration.globalGuidanceList.slice() : [];
					// promptScanRefusalFor — '' when no scan is declared or nothing hits, else the run's refusal naming the subject,
					// the pattern and the surface. surfaceTextByName is a thunk so an undeclared scan renders no tool text at all.
					const promptScanRefusalFor = ({ subjectStableId, surfaceTextByName }) => {
						if (args.compiledPromptScan === null) {
							return '';
						}
						const { hit } = promptIdentifierScanLib.scanSurfaces({ compiledScan: args.compiledPromptScan, surfaceTextByName: surfaceTextByName() });
						return hit === null
							? ''
							: refuse.byName({ moduleName, what: `prompt identifier scan hit for subject ${subjectStableId}: pattern '${hit.patternName}' matched '${hit.matchedText}' in the ${hit.surfaceName}`, where: 'a hub identifier must never reach the judge (SPEC-sifStructuralBridge-replacement §9 A19); remove it from the source text or the rendering, never from the scan' }).message;
					};
					// renderOneTask — the rendering half of a judged task: its question, scanned, ready to ask (⟪F-4, Build 3⟫ split from the
					// judging half, judgeRenderedTask, so the stale-hit pre-pass sees every question first; the text below is unchanged)
					const renderOneTask = (oneTask, taskIndex, taskDone) => {
						const subjectNode = args.subjectNodeByStableId[oneTask.baseRecord.subjectStableId];
						// the source's own material is MERGED over every row of the group in LOCATOR order (never walk order —
						// BG-DET c): per column, the distinct values sorted and joined, so the rendered question is order-free
						const orderedAssertionList = oneTask.groupAssertionList.slice().sort((leftAssertion, rightAssertion) => compareStrings(locatorTextFor(leftAssertion), locatorTextFor(rightAssertion)));
						const mergedByColumn = (pick) => {
							const valueListByColumn = {};
							orderedAssertionList.forEach((oneAssertion) => {
								const valueByColumn = pick(oneAssertion);
								Object.keys(valueByColumn === undefined || valueByColumn === null ? {} : valueByColumn).forEach((oneColumn) => {
									const oneValue = valueByColumn[oneColumn];
									if (oneValue === undefined || oneValue === null || String(oneValue) === '') {
										return;
									}
									(valueListByColumn[oneColumn] = valueListByColumn[oneColumn] || []).push(String(oneValue));
								});
							});
							return Object.keys(valueListByColumn).reduce((soFar, oneColumn) => ({ ...soFar, [oneColumn]: Array.from(new Set(valueListByColumn[oneColumn])).sort().join(' | ') }), {});
						};
						const sourceElement = {
							name: typeof subjectNode.properties.name === 'string' && subjectNode.properties.name.trim() !== '' ? subjectNode.properties.name : subjectNode.stableId,
							stableId: subjectNode.stableId,
							// a labelled judgment unit's partition label is one more subject line, under the declared name (phase B4p)
							material: Object.keys(subjectNode.properties)
								.filter((oneName) => subjectMaterialNameList.indexOf(oneName) !== -1)
								.reduce((soFar, oneName) => ({ ...soFar, [oneName]: subjectNode.properties[oneName] }), typeof oneTask.baseRecord.judgmentPartitionLabel === 'string' ? { [bridgeDeclaration.judgmentPartition.renderedPropertyName]: oneTask.baseRecord.judgmentPartitionLabel } : {}),
							evidence: { subject: mergedByColumn((oneAssertion) => (oneAssertion.evidence ? oneAssertion.evidence.subject : {})), assertion: mergedByColumn((oneAssertion) => (oneAssertion.evidence ? oneAssertion.evidence.assertion : {})) },
							sourceLabelByColumn: mergedByColumn((oneAssertion) => oneAssertion.sourceLabelByColumn),
							sourceNoteByColumn: mergedByColumn((oneAssertion) => oneAssertion.sourceNoteByColumn),
						};
						// ⟪lane JEVQ, 2026-10-13⟫ a variant whose split question carries the owning construct's definition gets it
						// HERE, read from the source standard's own nodes through the plugin's declared source (registration has
						// required the declaration for such a variant). Text, or the reason there is none; never borrowed. Every
						// other variant's source element is exactly what it was.
						if (evidenceRendererLib.JUDGE_PROMPT_VARIANT_REGISTRY[judgePromptVariant].requiresOwningConstructDefinitionSource) {
							const owningDefinition = owningConstructDefinitionLib.owningConstructDefinitionFor({ subjectNode, subjectNodeByStableId: args.subjectNodeByStableId, owningConstructDefinitionSource: bridgeDeclaration.owningConstructDefinitionSource });
							if (owningDefinition.error) {
								taskDone(owningDefinition.error.message);
								return;
							}
							sourceElement.owningConstructDefinition = owningDefinition.owningConstructDefinition;
							sourceElement.owningConstructDefinitionAbsentReason = owningDefinition.absentReason;
							report.owningConstructDefinitionCoverage = report.owningConstructDefinitionCoverage === null ? { renderedCount: 0, absentCountByReason: {} } : report.owningConstructDefinitionCoverage;
							if (owningDefinition.absentReason === null) {
								report.owningConstructDefinitionCoverage.renderedCount += 1;
							} else {
								report.owningConstructDefinitionCoverage.absentCountByReason[owningDefinition.absentReason] = (report.owningConstructDefinitionCoverage.absentCountByReason[owningDefinition.absentReason] || 0) + 1;
							}
						}
						const candidatePool = oneTask.pool.map((oneCard) => ({ card: oneCard, seatReason: oneTask.seatReason === null ? oneTask.seatReasonByStableId[oneCard.stableId] : oneTask.seatReason }));
						const withEvidenceHooks = (hooksDone) => {
							const hookState = { perCandidateNoteByStableId: {}, promptSegmentList: [], nominatedByStableId: {} };
							const afterNominate = () => {
								if (!bridgeDeclaration.evidenceHooksDeclared.walkEvidence) {
									hooksDone('', hookState);
									return;
								}
								bridgeHooks.walkEvidence({ sourceElement: { ...sourceElement }, candidatePool: candidatePool.map((oneSeat) => ({ ...oneSeat.card })), sourceReader: evidenceView }, (walkError, walkedEvidence) => {
									if (walkError) {
										hooksDone(`walkEvidence: ${walkError}`);
										return;
									}
									if (!isPlainObject(walkedEvidence) || !isPlainObject(walkedEvidence.perCandidateNoteByStableId) || !Array.isArray(walkedEvidence.promptSegmentList)) {
										hooksDone(refuse.byName({ moduleName, what: 'walkEvidence returned no { perCandidateNoteByStableId, promptSegmentList }', where: 'the hook contract' }).message);
										return;
									}
									hookState.perCandidateNoteByStableId = walkedEvidence.perCandidateNoteByStableId;
									hookState.promptSegmentList = walkedEvidence.promptSegmentList;
									hooksDone('', hookState);
								});
							};
							if (!bridgeDeclaration.evidenceHooksDeclared.nominate) {
								afterNominate();
								return;
							}
							bridgeHooks.nominateCandidates({ sourceElement: { ...sourceElement }, candidatePool: candidatePool.map((oneSeat) => ({ ...oneSeat.card })) }, (nominateError, nominationList) => {
								if (nominateError) {
									hooksDone(`nominateCandidates: ${nominateError}`);
									return;
								}
								if (!Array.isArray(nominationList)) {
									hooksDone(refuse.byName({ moduleName, what: 'nominateCandidates returned no list', where: '[{ candidateStableId, rationale }]' }).message);
									return;
								}
								for (let nominationIndex = 0; nominationIndex < nominationList.length; nominationIndex++) {
									const oneNomination = nominationList[nominationIndex];
									if (!isPlainObject(oneNomination) || typeof oneNomination.rationale !== 'string' || oneNomination.rationale.trim() === '') {
										hooksDone(refuse.byName({ moduleName, what: `nomination ${nominationIndex} carries no rationale`, where: 'a nomination without rationale is refused (BR-016)' }).message);
										return;
									}
									if (!candidatePool.some((oneSeat) => oneSeat.card.stableId === oneNomination.candidateStableId)) {
										hooksDone(refuse.byName({ moduleName, what: `nomination ${nominationIndex} names stableId ${JSON.stringify(oneNomination.candidateStableId)}, which is not in the filtered pool`, where: 'the hook adds EVIDENCE, never a candidate' }).message);
										return;
									}
									hookState.nominatedByStableId[oneNomination.candidateStableId] = oneNomination.rationale;
								}
								afterNominate();
							});
						};
						withEvidenceHooks((hookError, hookState) => {
							if (hookError) {
								taskDone(`${moduleName}: ${hookError}`);
								return;
							}
							const decoratedPool = candidatePool.map((oneSeat) => (hookState.nominatedByStableId[oneSeat.card.stableId] !== undefined ? { ...oneSeat, nominatedBy: bridgeDeclaration.bridgeName, nominationRationale: hookState.nominatedByStableId[oneSeat.card.stableId] } : oneSeat));
							const question = { ...evidenceRendererLib.renderQuestion({ sourceElement, candidatePool: decoratedPool, globalGuidanceList, perCandidateNoteByStableId: hookState.perCandidateNoteByStableId, promptSegmentList: hookState.promptSegmentList, judgePromptVariant, renderingAllowList: bridgeDeclaration.renderingAllowList, blindingNameList: bridgeDeclaration.blindingDeclaration, renderedProseIdentifierRule: renderedProseIdentifierRuleOf(bridgeDeclaration) }), toolCandidateNoun };
							if (question.error) {
								taskDone(question.error.message);
								return;
							}
							const questionScanRefusal = promptScanRefusalFor({ subjectStableId: oneTask.baseRecord.subjectStableId, surfaceTextByName: () => promptIdentifierScanLib.questionSurfaceTextByName({ predicateRule: bridgeDeclaration.predicateSource.predicateRule, question }) });
							if (questionScanRefusal) {
								taskDone(questionScanRefusal);
								return;
							}
							const reaskPromptRefusalFor = (reaskUserPrompt) => promptScanRefusalFor({ subjectStableId: oneTask.baseRecord.subjectStableId, surfaceTextByName: () => ({ reaskUserPrompt }) });
							taskDone('', { oneTask, question, orderedAssertionList, reaskPromptRefusalFor });
						});
					};
					// ⟪F-4, Build 3⟫ judgeRenderedTask — the judging half of a judged task, over the question renderOneTask rendered. The render
					// half is unchanged (every prompt byte-identical); the split lets the stale-hit pre-pass see every question before any is asked.
					const judgeRenderedTask = ({ oneTask, question, orderedAssertionList, reaskPromptRefusalFor, staleHitReaskApproved }, taskIndex, taskDone) => {
						judgeComponentLib.judgeOne({ question, judgeClient, judgmentCache: spec.judgmentCache, matchForensics: spec.matchForensics, budget, pairKey, generation, debugMark, reaskPromptRefusalFor, judgeConfigCacheDigest, spendPricer: spec.inferenceConfig.spendPricer, staleHitReaskApproved }, (judgeError, judged, judgeFault) => {
							if (judgeError) {
								// ⟪RULING 14:55 (a) THE NET⟫ a rationale-FORM refusal after its one re-ask names the SUBJECT in
								// refusalList and the run CARRIES ON. No edge, no default, and explicitly NOT recorded as an
								// abstention — the judge HAD an opinion and it is preserved in forensics; filing it as "no
								// opinion" would put a falsehood in the graph. Every other judge error still stops the run.
								if (isPlainObject(judgeFault) && judgeFault.kind === 'rationaleFormRefusedTwice') {
									report.refusalList.push({ kind: 'rationaleFormRefusedTwice', subjectStableId: oneTask.baseRecord.subjectStableId, promptHash: question.promptHash, detail: judgeError });
									taskDone('');
									return;
								}
								taskDone(judgeError);
								return;
							}
							report.discardedPredicateKeyCount += judged.discardedPredicateKeyCount;
							// ⟪spend ledger R1, 2026-10-21⟫ the money beside the counts: each paid attempt's spend record (a re-asked unit has two)
							report.judgeSpend = judged.spendRecordList.reduce((judgeSpend, spendRecord) => spendRecordLib.judgeSpendTotalsWith({ judgeSpend, spendRecord }), report.judgeSpend);
							// ⟪F-4, Build 3⟫ a hit served from a supersession and an approved stale hit's re-ask are each counted under their own
							// word, never under servedFromCache or asked
							if (judged.servedFromSupersession === true) {
								countStaleHitKind({ judgeSpend: report.judgeSpend, countName: 'servedFromSupersession' });
							} else if (judged.cacheHit) {
								report.judgeSpend.servedFromCache += 1;
							} else {
								if (judged.staleHitReasked === true) {
									countStaleHitKind({ judgeSpend: report.judgeSpend, countName: 'staleHitReasked' });
								} else {
									report.judgeSpend.asked += 1;
								}
								if (Number.isInteger(judged.reaskCount) && judged.reaskCount > 0) {
									report.judgeSpend.rationaleReaskCount += judged.reaskCount;
								}
							}
							// the FROZEN judge record: evidence BY REFERENCE (promptHash, rendererVersion, judgeModel) + the ordinal and
							// category — never cacheHit / usage / attempts (run-variable; they live in the report and forensics)
							const judgeRecord = { promptHash: judged.promptHash, rendererVersion: runRendererVersion, judgeModel: judged.judgeModel, choice: judged.choice, category: judged.category };
							// a real abstention's SCHEMA-FORCED category rides in the frozen record only when present (RULING 2026-08-16, judgeComponent)
							if (judged.reportedCategoryOnAbstain !== undefined && judged.reportedCategoryOnAbstain !== null) {
								judgeRecord.reportedCategoryOnAbstain = judged.reportedCategoryOnAbstain;
							}
							// the judge's rationale word for word, picks and abstentions alike, when the plugin opts in
							if (recordsJudgeConfig) {
								judgeRecord.rationale = judged.rationale;
							}
							// ⟪campaign P3, W-B-3 (V1-C08, G7)⟫ the judge's own numbers, verbatim, when its provider reports any
							// (Jev); omitted when null, so a text judge's block text is what it was
							if (judged.judgeSummary !== null && judged.judgeSummary !== undefined) {
								judgeRecord.judgeSummary = judged.judgeSummary;
							}
							// the relation the judge itself named, on a pick under a rule with a predicate slot (phase B3b,
							// 2026-09-28). An abstention names none, and under categoryTable-v1 the answer carries no predicate at all.
							if (judged.chosenCardStableId !== null && judged.predicate !== undefined) {
								judgeRecord.predicate = judged.predicate;
							}
							// ⟪lane QUAL, 2026-10-13⟫ the rendering's provenance rides on every record of a pool it touched: the cards
							// whose qualifier was rendered into the name, and the identical cards collapsed into one choice. Omitted when
							// both are empty, so a record from an untouched pool freezes exactly as it did.
							const cardRenderingMarker = {
								...(question.qualifiedCardStableIdList.length > 0 ? { qualifiedCardStableIdList: question.qualifiedCardStableIdList } : {}),
								...(question.cardCollapseList.length > 0 ? { cardCollapseList: question.cardCollapseList } : {}),
							};
							if (judged.chosenCardStableId === null) {
								report.judgeSpend.abstained += 1;
								taskDone('', { ...oneTask.baseRecord, objectStableId: null, predicate: null, predicateAssertedBy: null, sourceLabel: null, confidence: null, abstained: true, judge: judgeRecord, renderedPoolStableIdList: question.renderedPoolStableIdList, ...cardRenderingMarker });
								return;
							}
							// WHERE A PICK'S PREDICATE COMES FROM is a registry keyed by the declared predicateSource.kind —
							// never a branch on matchBasis. For the three documentary kinds it comes from the SOURCE ROW
							// that named the picked card (a tentative row's predicateIfPicked, a predicate row's
							// predicate); the judge never names the relation. For kind 'judge' there IS no source row,
							// and the declared predicate rule decides (JUDGE_PICK_PREDICATE_BY_PREDICATE_RULE; the rule is
							// named in the block header). Under 'categoryTable-v1' the plugin's predicateByCategory table maps the
							// judge's CATEGORY to a relation — a v1 approximation (RULING §11.7 (a)), total by construction
							// because the table is refused at declaration time unless it names every judge category. Under
							// 'judgeSlot-v1' the judge names the relation itself (SPEC §9 A11).
							const pickPredicateResolved = PICK_PREDICATE_RESOLVER_BY_SOURCE_KIND[bridgeDeclaration.predicateSource.kind]({ judged, oneTask, orderedAssertionList });
							if (pickPredicateResolved.error) {
								taskDone(pickPredicateResolved.error.message);
								return;
							}
							// ⟪lane QUAL⟫ A PICK ON A COLLAPSED CARD RESOLVES TO EVERY MEMBER: one record per member, each carrying the
							// same judgment and the collapse that explains it. An uncollapsed pick is the one record it always was.
							const memberStableIdList = evidenceRendererLib.memberStableIdListFor({ cardCollapseList: question.cardCollapseList, chosenCardStableId: judged.chosenCardStableId });
							taskDone('', memberStableIdList.map((memberStableId) => ({ ...oneTask.baseRecord, objectStableId: memberStableId, predicate: pickPredicateResolved.predicate, predicateAssertedBy: pickPredicateResolved.predicateAssertedBy, sourceLabel: pickPredicateResolved.sourceLabel, confidence: judged.confidence, abstained: false, judge: judgeRecord, renderedPoolStableIdList: question.renderedPoolStableIdList, ...cardRenderingMarker })));
						});
					};
					// ⟪JOB 1, 2026-09-07⟫ THE JUDGE RUNS AT THE SLOWER OF TWO CEILINGS. JUDGE_CONCURRENCY is what this
					// FRAMEWORK will drive; maxConcurrency is what THIS PROVIDER declares it can take (JUDGE_PROVIDER_SHAPE,
					// apps/graph-builder/interfaces.js). min(), never max(): a local model serving one request at a time must
					// BOUND the framework rather than be drowned by it. Refused BY NAME when absent or not a positive integer
					// — Math.min(4, undefined) is NaN, and a NaN concurrency is a defect that surfaces far from its cause.
					if (!Number.isInteger(judgeClient.maxConcurrency) || judgeClient.maxConcurrency < 1) {
						next(refuse.byName({ moduleName, what: `judge provider '${judgeClient.model}' declares maxConcurrency ${JSON.stringify(judgeClient.maxConcurrency)}`, where: 'every judge provider declares a positive-integer maxConcurrency (JUDGE_PROVIDER_SHAPE); the run drives the judge at min(JUDGE_CONCURRENCY, maxConcurrency) and there is no default' }).message);
						return;
					}
					// ⟪F-4, Build 3, ruled by STAID_HYACINTH 2026-11-30⟫ THE STALE-HIT PRE-PASS. A stale hit (a cached judgment whose
					// chosen card is not in today's rendered pool: the same prompt text over changed card identities) is a miss, but its
					// paid re-ask is never automatic. Before ANY question of this bridge is asked, every rendered question is looked up
					// (cacheStatusFor: asks nobody, writes nothing); the stale hits are counted and priced from what their rows cost
					// to fill (a row that predates the filling-spend record is counted UNPRICED, by name, never as zero). Any stale hit
					// without the operator's approval for exactly that count (--approveStaleHitReask=<bridgeName>:<count>, which reaches
					// here as inferenceConfig.staleHitReaskApprovalCountByBridgeName) refuses the run by name. The debug judge reads no
					// cache, so it has no stale hits and no pre-pass.
					const approvedStaleHitCount = staleHitApprovalCountFor({ inferenceConfig: spec.inferenceConfig, bridgeName: bridgeDeclaration.bridgeName });
					const staleHitPrePassFor = ({ renderedTaskList }, prePassDone) => {
						if (approvedStaleHitCount.error) {
							prePassDone(approvedStaleHitCount.error);
							return;
						}
						if (debugMark !== undefined && debugMark !== null) {
							prePassDone(approvedStaleHitCount.count === null ? '' : refuse.byName({ moduleName, what: `--approveStaleHitReask approves ${approvedStaleHitCount.count} stale hit(s) for bridge ${bridgeDeclaration.bridgeName}, but the debug judge reads no judgment cache`, where: 'an approval that cannot be used is refused, never ignored' }).message, false);
							return;
						}
						const staleHitList = [];
						const lookUpOne = (renderedTask, taskIndex, lookUpDone) =>
							judgeComponentLib.cacheStatusFor({ question: renderedTask.question, judgeClient, judgmentCache: spec.judgmentCache, judgeConfigCacheDigest }, (statusError, cacheStatus) => {
								if (statusError) {
									lookUpDone(statusError);
									return;
								}
								if (cacheStatus.cacheStatus === 'staleHit') {
									staleHitList.push({ subjectStableId: renderedTask.oneTask.baseRecord.subjectStableId, promptHash: renderedTask.question.promptHash, staleFillingSpendCallList: cacheStatus.staleFillingSpendCallList });
								}
								lookUpDone('');
							});
						boundedRunnerLib.runBounded({ itemList: renderedTaskList, concurrency: 1, oneItem: lookUpOne }, (lookUpError) => {
							if (lookUpError) {
								prePassDone(lookUpError);
								return;
							}
							const staleHitPrice = staleHitPriceFor({ staleHitList, spendPricer: spec.inferenceConfig.spendPricer });
							if (staleHitPrice.error) {
								prePassDone(refuse.byName({ moduleName, what: `the stale hits of bridge ${bridgeDeclaration.bridgeName} could not be priced: ${staleHitPrice.error}`, where: 'a stale hit is priced from what its row cost to fill, before any paid call' }).message);
								return;
							}
							const staleHitText = `${staleHitList.length} stale cache hit(s) (a cached judgment whose chosen card is not in today's rendered pool; first: subject ${staleHitList.length > 0 ? staleHitList[0].subjectStableId : 'none'}); re-asking them costs about $${staleHitPrice.pricedUsd.toFixed(4)} for ${staleHitList.length - staleHitPrice.unpricedCount}, and ${staleHitPrice.unpricedCount} more are UNPRICED (their rows predate the filling-spend record)`;
							if (approvedStaleHitCount.count === null && staleHitList.length > 0) {
								prePassDone(refuse.byName({ moduleName, what: `bridge ${bridgeDeclaration.bridgeName} has ${staleHitText}; nothing was asked`, where: `a paid re-ask is never automatic: approve exactly this count with --approveStaleHitReask=${bridgeDeclaration.bridgeName}:${staleHitList.length}, or leave the cache as it is` }).message);
								return;
							}
							if (approvedStaleHitCount.count !== null && approvedStaleHitCount.count !== staleHitList.length) {
								prePassDone(refuse.byName({ moduleName, what: `--approveStaleHitReask approves ${approvedStaleHitCount.count} stale hit(s) for bridge ${bridgeDeclaration.bridgeName}, but it has ${staleHitText}; nothing was asked`, where: `an approval names the exact count it approves (--approveStaleHitReask=${bridgeDeclaration.bridgeName}:${staleHitList.length}); more or fewer is refused` }).message);
								return;
							}
							if (staleHitList.length > 0) {
								report.judgeSpend.staleHitApprovedCount = staleHitList.length;
								say(`stale-hit pre-pass: APPROVED re-ask of ${staleHitText} (--approveStaleHitReask=${bridgeDeclaration.bridgeName}:${approvedStaleHitCount.count})`);
							}
							prePassDone('', staleHitList.length > 0);
						});
					};
					boundedRunnerLib.runBounded({ itemList: args.judgedTaskList, concurrency: Math.min(JUDGE_CONCURRENCY, judgeClient.maxConcurrency), oneItem: renderOneTask }, (renderError, renderedTaskList) => {
						if (renderError) {
							next(renderError);
							return;
						}
						staleHitPrePassFor({ renderedTaskList }, (prePassError, staleHitReaskApproved) => {
							if (prePassError) {
								next(prePassError);
								return;
							}
							boundedRunnerLib.runBounded({ itemList: renderedTaskList.map((renderedTask) => ({ ...renderedTask, staleHitReaskApproved })), concurrency: Math.min(JUDGE_CONCURRENCY, judgeClient.maxConcurrency), oneItem: judgeRenderedTask }, (runnerError, judgedRecordList) => {
								if (runnerError) {
									next(runnerError);
									return;
								}
								// ⟪RULING 14:55 (a)⟫ a subject refused for rationale FORM yields NO decision record — it is named in
								// refusalList instead — so the runner's slot for it is empty. Drop the empty slots BY NAME here
								// rather than letting an undefined ride into decisionRecordList, where it reaches the freeze and
								// the materialiser as a record with no fields. The count is reconciled against refusalList so a
								// hole from any OTHER cause cannot hide in this filter.
								// a judged task yields ONE record, or (lane QUAL) a LIST of them for a pick on a collapsed card, one per member;
								// concat takes either
								const yieldedTaskYieldList = judgedRecordList.filter((oneTaskYield) => oneTaskYield !== undefined && oneTaskYield !== null);
								const namedRefusalCount = report.refusalList.filter((oneRefusal) => oneRefusal.kind === 'rationaleFormRefusedTwice').length;
								if (judgedRecordList.length - yieldedTaskYieldList.length !== namedRefusalCount) {
									next(refuse.byName({ moduleName, what: `${judgedRecordList.length - yieldedTaskYieldList.length} judged task(s) yielded no record but only ${namedRefusalCount} subject(s) are named in refusalList`, where: 'every missing decision record must be accounted for by a NAMED refusal; an unexplained hole is refused, never filtered away' }).message);
									return;
								}
								const yieldedRecordList = yieldedTaskYieldList.reduce((soFar, oneTaskYield) => soFar.concat(oneTaskYield), []);
								say(`judged: ${yieldedTaskYieldList.length} (asked ${report.judgeSpend.asked}, cache ${report.judgeSpend.servedFromCache}${report.judgeSpend.staleHitReasked === undefined ? '' : `, stale re-asked ${report.judgeSpend.staleHitReasked}`}${report.judgeSpend.servedFromSupersession === undefined ? '' : `, from supersession ${report.judgeSpend.servedFromSupersession}`}, abstained ${report.judgeSpend.abstained}, rationaleForm refused ${namedRefusalCount}; judge ${judgeKind})`);
								if (report.owningConstructDefinitionCoverage !== null) {
									say(`owning-construct definitions (lane JEVQ): rendered ${report.owningConstructDefinitionCoverage.renderedCount}; absent ${JSON.stringify(report.owningConstructDefinitionCoverage.absentCountByReason)}`);
								}
								next('', { ...args, judgedRecordList: yieldedRecordList, judgeKind });
							});
						});
					});
				});

				// STEP 8 — FREEZE: header + census; save; then materialise from the block JUST FROZEN; export
				taskList.push((args, next) => {
					const decisionRecordList = args.decisionRecordList.concat(args.judgedRecordList);
					const uniquenessRefusal = materialiserLib.edgeUniquenessRefusal(decisionRecordList);
					if (uniquenessRefusal) {
						next(uniquenessRefusal.message);
						return;
					}
					const provisionalCensus = censusLib.cardinalityCensus({
						decisionRecordList,
						subjectCollisionList: args.subjectCollisionList,
						sourceGapList: args.sourceGapList,
						sentinelDroppedCount: args.sentinelDroppedCount,
						sentinelLabelledRowCount: args.sentinelLabelledRowCount,
						labelRefusedCount: args.labelRefusedCount,
						manyToOneSubjectCount: args.manyToOneSubjectCount,
						refusedValueTierAssertionCount: args.refusedValueTierAssertionCount,
						edgeCount: materialiserLib.plannedEdgeList(decisionRecordList).length,
						contentionCensus: args.contention,
						indexCollisionCount: args.contention.contendedKeyCount,
						labelledSubjectCount: args.labelledSubjectCount,
						inScopeSubjectCount: args.inScopeSubjectCount,
					});
					const retrievalHeader = candidateRetrievalHeaderValueFor(bridgeDeclaration.candidateRetrieval);
					if (retrievalHeader.error) {
						next(retrievalHeader.error.message);
						return;
					}
					const header = {
						frameworkGeneration: decisionBlockLib.FRAMEWORK_GENERATION,
						frameworkFingerprint: decisionBlockLib.frameworkFingerprint(),
						rendererVersion: runRendererVersion,
						bridgeName: bridgeDeclaration.bridgeName,
						pluginVersion: bridgeDeclaration.pluginVersion,
						declarationDigest,
						labelTableDigest,
						remodelTableDigest: args.remodelTableDigest,
						matchBasis: bridgeDeclaration.matchBasis,
						producerKind: bridgeDeclaration.producerKind,
						judgeKind: args.judgeKind,
						// absent is absent: a documentary run stamps null rather than inventing a rule or a K
						predicateRule: bridgeDeclaration.predicateSource.predicateRule === undefined ? null : bridgeDeclaration.predicateSource.predicateRule,
						// the DECLARED object canonicalised by its method row (R-BR-7), or null for a basis that declares no retrieval
						candidateRetrieval: retrievalHeader.headerValue,
						subjectScopeDigest: args.scopeDigest === undefined ? null : args.scopeDigest,
						sourceWindow: args.windowMark === undefined ? null : args.windowMark,
						blindingDeclaration: bridgeDeclaration.blindingDeclaration.slice(),
						sourceStandardName,
						sourceVersion: String(sourceVersion),
						hubName: args.hubName,
						hubVersion: String(hubVersion),
						sourceChannelDigestByKey: args.sourceChannelDigestByKey,
						contentionCensus: args.contention,
						cardinalityCensus: provisionalCensus,
						generation,
					};
					if (recordsJudgeConfig) {
						Object.assign(header, runJudgeConfigHeader);
					}
					// ⟪Build 22 part 2, D18⟫ the judged bases, frozen when the caller named them; a caller that names none freezes a
					// block without them, which replay reports as unprotected exactly as it does every block frozen before this build
					if (runJudgedBase.recorded) {
						Object.assign(header, runJudgedBase.baseBlockRefIdByHeaderName);
					}
					const refusalList = report.refusalList.map((oneRefusal) => ({ ...oneRefusal }));
					const frozen = decisionBlockLib.frozenTextFor({ header, decisionRecordList, refusalList });
					if (frozen.error) {
						next(frozen.error.message);
						return;
					}
					const decisionBlockHash = decisionBlockLib.blockIdFor({ frozenText: frozen.frozenText });
					spec.decisionStore.saveDecisionBlock({ pairKey, frozenText: frozen.frozenText, decisionBlockHash }, (saveError, saved) => {
						if (saveError) {
							next(`${moduleName}: saveDecisionBlock FAILED (FATAL, never a warning — BR-069): ${saveError}`);
							return;
						}
						say(`froze decision block ${decisionBlockHash} (${saved.alreadyPresent ? 'already present — idempotent' : 'saved'}); census per subject ${JSON.stringify(provisionalCensus.perSubject)}`);
						const parsed = decisionBlockLib.parseFrozenText(frozen.frozenText);
						if (parsed.error) {
							next(parsed.error.message);
							return;
						}
						next('', { ...args, frozenBlock: parsed.block, decisionBlockHash });
					});
				});
				taskList.push((args, next) => {
					args.reader.close((closeError) => {
						if (closeError) {
							next(closeError);
							return;
						}
						materialiseAndReport({ block: args.frozenBlock, decisionBlockHash: args.decisionBlockHash, exportSssom: true, cardByStableId: args.cardByStableId }, (tailError, tail) => (tailError ? next(tailError) : next('', { ...args, ...tail })));
					});
				});
				pipeRunner(taskList.getList(), {}, (pipelineError, args) => {
					if (pipelineError) {
						callback(pipelineError);
						return;
					}
					callback('', args.runReport);
				});
			};

			if (mode === MODE_MATERIALISE) {
				materialiseMode();
			} else {
				rejudgeMode();
			}
		};

		// -----------------------------------------------------------------
		// the public surface (§3.3)
		// -----------------------------------------------------------------
		// describeBridge — READ a registered plugin's declaration WITHOUT running it, so build.js can refuse a
		// colliding recipe BEFORE PHASE A (RULING FJ-P7-1), so it costs neither a forge nor a judge. It exists
		// because the orchestrator never
		// sees a declaration: it passes a bridge NAME to run() and the lookup happens in here.
		//
		// IT TAKES `source` BECAUSE lookupPlugin REQUIRES IT — a plugin runs only for the standard it sits
		// under (BR-009), and the recipe entry's source is the value the run itself would be checked against.
		// Resolving without it would let this pre-check pass on a pairing that run() would later refuse, which
		// is worse than not checking at all.
		//
		// Returns { description } or { error }. Never throws, and never substitutes a default for an
		// unregistered name — the refusal names the bridge and lists what IS registered.
		const describeBridge = ({ bridgeName, source } = {}) => {
			const looked = pluginRegistryLib.lookupPlugin({ registry, bridgeName, standardKey: source });
			if (looked.error) {
				return { error: looked.error.message };
			}
			const declaration = looked.entry.bridgeDeclaration;
			return {
				description: Object.freeze({
					bridgeName: declaration.bridgeName,
					source: declaration.standardKey,
					producerKind: declaration.producerKind,
					// UNDECLARED IS `undefined`, carried through as-is. A `null` here would read as "declared
					// nothing" and compare equal between two plugins that had each declared nothing — which is
					// exactly the tuple comparison the caller performs, so the distinction is load-bearing.
					subjectDiscriminator: declaration.subjectDiscriminator,
				}),
			};
		};

		return {
			run,
			describeBridge,
			registerPlugin: pluginRegistryLib.registerPlugin,
			contracts: Object.freeze({
				BRIDGE_DECLARATION_CONTRACT: bridgePluginContractLib.BRIDGE_DECLARATION_CONTRACT,
				BRIDGE_HOOK_CONTRACT: bridgePluginContractLib.BRIDGE_HOOK_CONTRACT,
				MATCH_BASIS_LIST,
				PRODUCER_KIND_LIST,
				RESOLUTION_LIST,
				CLASSIFICATION_REGISTRY: classificationLib.CLASSIFICATION_REGISTRY,
				CLASSIFICATION_LIST: classificationLib.CLASSIFICATION_LIST,
				PREDICATE_SOURCE_KIND_LIST,
				PREDICATE_ASSERTED_BY_LIST,
				LABEL_DISPOSITION_LIST,
				TRANSFORM_REGISTRY: transformRegistryLib.TRANSFORM_REGISTRY,
				RUN_CONFIG_KEY_LIST,
				RUN_REPORT_RESULT_KEYS,
				CONFIDENCE_BAND_TABLE: confidenceBandTableLib.CONFIDENCE_BAND_TABLE,
				BRIDGE_ALLOWANCE_REGISTRY: bridgeAllowanceRegistryLib.BRIDGE_ALLOWANCE_REGISTRY,
				SEAT_REASON_LIST: representationPolicyLib.SEAT_REASON_LIST,
				SEAM_SPEC_KEY_LIST,
				DEP_NAME_LIST,
			}),
			constants: Object.freeze({
				FRAMEWORK_GENERATION: decisionBlockLib.FRAMEWORK_GENERATION,
				RENDERER_VERSION: evidenceRendererLib.RENDERER_VERSION,
				JUDGE_CONCURRENCY,
				MAX_JUDGMENT_COUNT_PER_RUN,
				PROPERTY_TIER,
			}),
			census: Object.freeze({ cardinalityCensus: censusLib.cardinalityCensus, contentionCensus: censusLib.contentionCensus }),
			decisionBlock: Object.freeze({ frozenTextFor: decisionBlockLib.frozenTextFor, blockIdFor: decisionBlockLib.blockIdFor, parseFrozenText: decisionBlockLib.parseFrozenText, canonicalText: decisionBlockLib.canonicalText, HEADER_KEY_ORDER: decisionBlockLib.HEADER_KEY_ORDER }),
			frameworkFingerprint: decisionBlockLib.frameworkFingerprint,
			refuse: Object.freeze({ byName: refuse.byName }),
			judge: Object.freeze({ judgeOne: judgeComponentLib.judgeOne }),
			exporter: Object.freeze({ toSssomTsv: sssomExporterLib.toSssomTsv, parseSssomTsv: sssomExporterLib.parseSssomTsv }),
			renderer: Object.freeze({ renderQuestion: evidenceRendererLib.renderQuestion }),
			vocabulary: Object.freeze({ SKOS_EDGE_TYPES, MAPPING_PROPERTIES }),
		};
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
module.exports.JUDGE_PICK_PREDICATE_BY_PREDICATE_RULE = JUDGE_PICK_PREDICATE_BY_PREDICATE_RULE;
