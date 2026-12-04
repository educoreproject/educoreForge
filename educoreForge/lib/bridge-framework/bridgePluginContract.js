'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// bridgePluginContract.js — BRIDGE_DECLARATION_CONTRACT + BRIDGE_HOOK_CONTRACT + their table-walk
// validators + the forbidden-substrate scan (SPEC-bridgeFramework-v1.md §4; RULINGS A3, BF6, BF7, BF10,
// BF13, BF14, BF18). The RETIRED interfaces.js BRIDGE_MODULE_SHAPE's successor (RULING P10).
//
// A plugin is DATA (bridgeDeclaration) + exactly the hooks named here (bridgeHooks). Validation is a
// TABLE WALK over the contract — the forgeDeclarationContract.js IDIOM, MIRRORED (the lift into a shared
// module is STRUCK, RULING BF12): every property has a `kind` checked by ONE registry of kind-checkers;
// closed values are enumerated as data; every refusal names the property and what to fix. PURE where it
// can be: the only I/O is the registration-time read of a document channel's HEADER ROW (RULING BF6 —
// coverage is checked at load) and the existence checks of the declared files (FF §5.4 "declared-but-
// broken refuses every build").
//
// Refused by name (SPEC §4.3): missing required key; UNKNOWN key; wrong kind; a closed value outside its
// list; producerKind disagreeing with matchBasis; predicateSource.kind outside the three; a table present
// without a column/labelTable kind or absent with one; a table predicate not SKOS; tupleFieldColumnMap
// lacking canonicalKey / naming a field outside the tuple / a transform outside the registry; a document
// channel whose file or checksum list is absent; a value channel not refuseByNameAndCount; a header
// column unclassified / a classified column absent / a duplicated header name unresolved by
// headerOverrideByIndex / a top-level reference naming a column no walk channel classified; a forgedGraph
// channel without channelPropertyList; a hook missing / unknown / wrong arity; a hook declared false but
// present; a forbidden require or function name; a non-empty compatibilityDeclarationList; a
// mappingProvider.url that is not a URL; globalGuidanceList present while globalGuidance is undeclared, or absent while it
// is declared (BR4: the key is REQUIRED iff the hook is true, FORBIDDEN otherwise); a candidateRetrieval with no
// method, a method outside CANDIDATE_RETRIEVAL_METHOD_REGISTRY, a field of another method, an unknown or absent
// field, a field value its rule refuses, a neighbourVote that neighbourVote.js refuses, or a neighbourVote
// owner.property named in blindingDeclaration (SPEC-bridgeRevision-091426.md §5).

const fs = require('fs');
const path = require('path');
const vocabularyLib = require(path.join(__dirname, '..', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', 'forge-framework', 'refuse'));
const transformRegistryLib = require('./transformRegistry');
const bridgeAllowanceRegistryLib = require('./bridgeAllowanceRegistry');
// neighbourVote.js owns neighbourVote-v1's closed lists (owner, siblings and referencedObject kinds; earnRule)
// and the refusal that reads them. The contract asks it rather than restating them, so a kind row added there
// is admitted here the same day. It requires only path, the refusal helper and ./candidateRetrieval: no cycle.
const neighbourVoteLib = require('./neighbourVote');
const candidateRetrievalMethodRegistryLib = require('./candidateRetrievalMethodRegistry');
const promptIdentifierScanLib = require('./promptIdentifierScan');
const renderedProseIdentifierRuleLib = require('./renderedProseIdentifierRule');
const judgmentPartitionLib = require('./judgmentPartition');
const materialisationFanoutLib = require('./materialisationFanout');
const owningConstructDefinitionLib = require('./owningConstructDefinition');
const declaredTargetResolutionLib = require('./declaredTargetResolution');
// ⟪JOB 3, 2026-09-07⟫ SELECT_CATEGORY_ENUM — the single source of truth for the judge's verdict
// categories. Required by the SAME path form confidenceBandTable.js:12 uses, from the same directory,
// for the same reason: this file's JUDGE_CATEGORY_LIST must be derived from the contract rather than
// restated beside it. evidenceContracts.js is standalone data with ZERO requires of its own (verified by
// JOB 0 and JOB 1 and re-measured for this edit), so it carries no construction-time side effect and
// cannot close a require cycle.
const { SELECT_CATEGORY_ENUM } = require(path.join(__dirname, '..', '..', 'apps', 'graph-builder', 'apps', 'bridge-maker', 'lib', 'evidenceContracts'));

const { SKOS_PREDICATES } = vocabularyLib;

const isPlainObject = (candidate) =>
	candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);

// ---------------------------------------------------------------------
// THE CLOSED VOCABULARIES (SPEC §3.3 contracts.*) — data the record carries
// ---------------------------------------------------------------------
// ⟪ctdlHub P6⟫ declaredIdentity: a spoke term whose OWN IRI is a hub-native term IRI (the same IRI, never a judgment) →
// EXACT_MATCH to that hub's TERM card. declared: a source's PUBLISHED assertion relating its own term to a DIFFERENT term of
// another standard → DECLARED_CORRESPONDENCE to that standard's BASE node, the predicate verbatim (never a match edge).
// ⟪hubGeneration phase 0, 2026-12-03; WORLDLY_CARAFE ruling (1)⟫ declaredNodeIdentity: declared identity's subjects and scope rule, written
// as DECLARED_CORRESPONDENCE owl:sameAs to the target standard's FORGED node itself (the hub-generation spec, draft 5 §4.4), never a card.
// 'declaredIdentity' stays registered so a block frozen under it still replays as it was frozen.
const MATCH_BASIS_LIST = Object.freeze(['standard', 'crosswalk', 'derived', 'declaredIdentity', 'declared', 'declaredNodeIdentity']);
const PRODUCER_KIND_LIST = Object.freeze(['authored', 'inferred']);
// producerKind is DECLARED and CHECKED against matchBasis (RULING A1): the two documentary bases are authored;
// a derived basis is inferred 1:1 (RULING §11.6 — the R6 reversal, owned)
const PRODUCER_KIND_BY_MATCH_BASIS = Object.freeze({ standard: 'authored', crosswalk: 'authored', derived: 'inferred', declaredIdentity: 'authored', declared: 'authored', declaredNodeIdentity: 'authored' });

// ---------------------------------------------------------------------
// SOURCE_ACQUISITION_REGISTRY — ONE frozen row per matchBasis saying HOW a run acquires its subjects and its
// candidate pools, and which declaration keys that acquisition requires and forbids (RULINGS §11.3, §11.9,
// §11.11; approved SABLE_RIVER 2026-08-17). It ABSORBS the former WALK_CHANNEL_SOURCE_KIND_BY_MATCH_BASIS.
//
// The orchestrator and the validators consult THE ROW. Neither ever tests the basis NAME — adding a basis is a
// row here plus a producer row in the two producer registries, never an edit to bridge-framework.js (BG-NOSUB
// (h) proves it: a twin that reintroduces a basis-name comparison in the orchestrator goes red by name).
//
//   walkChannelSourceKind      the sourceKind at least one WALK channel must carry; null = this basis walks
//                              NOTHING, and sourceChannelList must therefore be EMPTY (refused by name if not)
//   subjectGroupProducerKind   which registered producer builds subject groups (subjectGroupProducer.js)
//   poolProducerKind           which registered producer builds the candidate pool (poolProducer.js)
//   requiredDeclarationKeyList  declaration keys this basis REQUIRES (absent → refused by name)
//   forbiddenDeclarationKeyList declaration keys this basis FORBIDS (present → refused by name)
//   admitsMaterialisationFanout whether the optional materialisationFanout key (and so judgmentPartition, which requires
//                              it) may be declared: true only where each subject is one graph node whose instances can be
//                              read, and whose records carry them (phases B4p, B4a, 2026-09-28)
//   targetKeyTupleField        ⟪ctdlHub P6⟫ the tuple field a walked target is JOINED on (the pool is keyed by it): canonicalKey
//                              for the hub-card documentary bases, termIri for declared identity; null for a basis that walks
//                              nothing. The tupleFieldColumnMap must name it.
//   edgeShapeKind              ⟪ctdlHub P6⟫ what a picked record becomes in the graph, a row of the materialiser's
//                              EDGE_SHAPE_REGISTRY: skosMatchToHubCard (a SKOS match edge to a HubReference card) or
//                              declaredCorrespondenceToBaseNode (DECLARED_CORRESPONDENCE to a base node, predicate verbatim)
//   admitsJudgment             ⟪ctdlHub P6⟫ false for a basis whose source names every target (the declared bases): a judged task
//                              is refused by name in STEP 7 rather than asked, so zero judge calls is enforced, not hoped for
//   declaredTargetRuleListPresence ⟪ctdlHub P6⟫ 'required' | 'forbidden': whether the declaration carries declaredTargetRuleList
//                              (the namespace expansion rule a declared bridge resolves its raw targets by)
//   declaredTargetRuleKindList ⟪zeroBacklog lane C, 2026-10-22⟫ the rule kinds (declaredTargetResolution.js) the basis admits, or null
//                              where the list is forbidden: every kind for 'declared' (a base node, or a member reached from one);
//                              stableIdTemplate alone for 'declaredIdentity' (its target is a term card's termIri, never a member)
//   objectReferenceTier        ⟪ctdlHub P6⟫ the tier of hub card a match edge of this basis may reach (the write seam reads it):
//                              property for the hub-card bases, term for declared identity; null where the object is no card
// ---------------------------------------------------------------------
const EMPTY_NAME_LIST = Object.freeze([]);
const DOCUMENTARY_REQUIRED_HOOK_NAME_LIST = Object.freeze(['walkSourceAssertions', 'subjectStableIdFor']);
const DOCUMENTARY_REQUIRED_KEY_LIST = Object.freeze(['tupleFieldColumnMap', 'mappingProvider', 'predicateSource']);
// predicateByCategory is not in this list: its presence is ruled by the declared predicateRule (presentIff, below).
const DERIVED_ONLY_KEY_LIST = Object.freeze(['subjectSource', 'candidateRetrieval', 'renderingAllowList', 'judgePromptVariant', 'mappingTool']);
const SOURCE_ACQUISITION_REGISTRY = Object.freeze({
	standard: Object.freeze({
		walkChannelSourceKind: 'forgedGraph',
		subjectGroupProducerKind: 'walkAssertion',
		poolProducerKind: 'canonicalKeyIndex',
		targetKeyTupleField: 'canonicalKey',
		edgeShapeKind: 'skosMatchToHubCard',
		admitsJudgment: true,
		declaredTargetRuleListPresence: 'forbidden',
		declaredTargetRuleKindList: null,
		objectReferenceTier: 'property',
		requiredHookNameList: DOCUMENTARY_REQUIRED_HOOK_NAME_LIST,
		forbiddenHookNameList: EMPTY_NAME_LIST,
		requiredDeclarationKeyList: DOCUMENTARY_REQUIRED_KEY_LIST,
		forbiddenDeclarationKeyList: DERIVED_ONLY_KEY_LIST,
		admitsMaterialisationFanout: false,
	}),
	crosswalk: Object.freeze({
		walkChannelSourceKind: 'document',
		subjectGroupProducerKind: 'walkAssertion',
		poolProducerKind: 'canonicalKeyIndex',
		targetKeyTupleField: 'canonicalKey',
		edgeShapeKind: 'skosMatchToHubCard',
		admitsJudgment: true,
		declaredTargetRuleListPresence: 'forbidden',
		declaredTargetRuleKindList: null,
		objectReferenceTier: 'property',
		requiredHookNameList: DOCUMENTARY_REQUIRED_HOOK_NAME_LIST,
		forbiddenHookNameList: EMPTY_NAME_LIST,
		requiredDeclarationKeyList: DOCUMENTARY_REQUIRED_KEY_LIST,
		forbiddenDeclarationKeyList: DERIVED_ONLY_KEY_LIST,
		admitsMaterialisationFanout: false,
	}),
	derived: Object.freeze({
		walkChannelSourceKind: null,
		subjectGroupProducerKind: 'graphLabel',
		poolProducerKind: 'vectorRetrieval',
		targetKeyTupleField: null,
		edgeShapeKind: 'skosMatchToHubCard',
		admitsJudgment: true,
		declaredTargetRuleListPresence: 'forbidden',
		declaredTargetRuleKindList: null,
		objectReferenceTier: 'property',
		// A derived plugin has NO hooks at all. There is no document to walk, and a graph-sourced subject IS its
		// own stableId, so a subjectStableIdFor that returned anything but identity would be resolving a question
		// nobody asked. Both mandatory hooks are therefore FORBIDDEN here, which makes a derived plugin pure
		// DATA — a declaration and nothing else. That is the sharpest available answer to the design note's own
		// test ("was this a plugin on the framework, or a second system?").
		requiredHookNameList: EMPTY_NAME_LIST,
		forbiddenHookNameList: DOCUMENTARY_REQUIRED_HOOK_NAME_LIST,
		requiredDeclarationKeyList: Object.freeze(DERIVED_ONLY_KEY_LIST.concat(['predicateSource'])),
		// a derived producer names no join key and no mapping PROVIDER — the tool is the producer (Profile
		// §4.3 as amended, RULING §11.7 (c)): mapping_provider is ABSENT, mapping_tool is REQUIRED
		forbiddenDeclarationKeyList: Object.freeze(['tupleFieldColumnMap', 'mappingProvider']),
		admitsMaterialisationFanout: true,
	}),
	// ⟪ctdlHub P6, WORKORDER-P6 step 2⟫ the spoke's term IRI, walked off its forged node, joined on the target hub's TERM cards
	// (termIriIndex: the cards of referenceTier 'term', keyed by termIri). Documentary in every other respect: the source
	// names the target, so every record is specified or orphan, and nothing is judged.
	// ⟪zeroBacklog lane C, 2026-10-22; BRONZE_CROWN ruling, option A⟫ the HUB's declaredTargetRuleList (stableIdTemplate rules) decides
	// scope and key form: a subject key no rule matches is out of the hub's scope (counted, never an orphan); a matched key is filled
	// into the template and that is the termIri joined. So one standard facet, reading the source's own term form, pairs with any hub.
	declaredIdentity: Object.freeze({
		walkChannelSourceKind: 'forgedGraph',
		subjectGroupProducerKind: 'walkAssertion',
		poolProducerKind: 'termIriIndex',
		targetKeyTupleField: 'termIri',
		edgeShapeKind: 'skosMatchToHubCard',
		admitsJudgment: false,
		declaredTargetRuleListPresence: 'required',
		declaredTargetRuleKindList: Object.freeze(['stableIdTemplate']),
		objectReferenceTier: 'term',
		requiredHookNameList: DOCUMENTARY_REQUIRED_HOOK_NAME_LIST,
		forbiddenHookNameList: EMPTY_NAME_LIST,
		requiredDeclarationKeyList: DOCUMENTARY_REQUIRED_KEY_LIST,
		forbiddenDeclarationKeyList: DERIVED_ONLY_KEY_LIST,
		admitsMaterialisationFanout: false,
	}),
	// ⟪ctdlHub P6, WORKORDER-P6 step 3⟫ the source's published cross-IRI assertions, walked off its forged nodes, each raw target
	// resolved to a BASE node of the target standard by the plugin's declaredTargetRuleList (data: the namespace expansion rule),
	// the predicate taken verbatim from the assertion (predicateSource kind declaredPredicate). An unresolved target is an orphan
	// record, named in the block. Nothing is judged.
	declared: Object.freeze({
		walkChannelSourceKind: 'forgedGraph',
		subjectGroupProducerKind: 'walkAssertion',
		poolProducerKind: 'declaredTargetIndex',
		targetKeyTupleField: 'canonicalKey',
		edgeShapeKind: 'declaredCorrespondenceToBaseNode',
		admitsJudgment: false,
		declaredTargetRuleListPresence: 'required',
		declaredTargetRuleKindList: Object.freeze(Object.keys(declaredTargetResolutionLib.DECLARED_TARGET_RULE_KIND_REGISTRY)),
		objectReferenceTier: null,
		requiredHookNameList: DOCUMENTARY_REQUIRED_HOOK_NAME_LIST,
		forbiddenHookNameList: EMPTY_NAME_LIST,
		requiredDeclarationKeyList: DOCUMENTARY_REQUIRED_KEY_LIST,
		forbiddenDeclarationKeyList: DERIVED_ONLY_KEY_LIST,
		admitsMaterialisationFanout: false,
	}),
	// ⟪hubGeneration phase 0, 2026-12-03⟫ declared identity onto the FORGED node: the subjects, the walk and the HUB's rules deciding scope
	// are declaredIdentity's (a key no rule matches is out of the hub's scope, counted, never an orphan); the pool is the target
	// standard's BASE nodes, read as a declared bridge reads them; the edge is DECLARED_CORRESPONDENCE with the assertion's own
	// predicate (owl:sameAs: the same IRI names the same term). A matched key no base node holds is an orphan, named in the block.
	declaredNodeIdentity: Object.freeze({
		walkChannelSourceKind: 'forgedGraph',
		subjectGroupProducerKind: 'walkAssertion',
		poolProducerKind: 'identityTargetIndex',
		targetKeyTupleField: 'termIri',
		edgeShapeKind: 'declaredCorrespondenceToBaseNode',
		admitsJudgment: false,
		declaredTargetRuleListPresence: 'required',
		declaredTargetRuleKindList: Object.freeze(['stableIdTemplate']),
		objectReferenceTier: null,
		requiredHookNameList: DOCUMENTARY_REQUIRED_HOOK_NAME_LIST,
		forbiddenHookNameList: EMPTY_NAME_LIST,
		requiredDeclarationKeyList: DOCUMENTARY_REQUIRED_KEY_LIST,
		forbiddenDeclarationKeyList: DERIVED_ONLY_KEY_LIST,
		admitsMaterialisationFanout: false,
	}),
});
const SOURCE_ACQUISITION_ROW_KEY_LIST = Object.freeze(['walkChannelSourceKind', 'subjectGroupProducerKind', 'poolProducerKind', 'requiredHookNameList', 'forbiddenHookNameList', 'requiredDeclarationKeyList', 'forbiddenDeclarationKeyList', 'admitsMaterialisationFanout', 'targetKeyTupleField', 'edgeShapeKind', 'admitsJudgment', 'declaredTargetRuleListPresence', 'declaredTargetRuleKindList', 'objectReferenceTier']);
const SUBJECT_GROUP_PRODUCER_KIND_LIST = Object.freeze(['walkAssertion', 'graphLabel']);
const POOL_PRODUCER_KIND_LIST = Object.freeze(['canonicalKeyIndex', 'vectorRetrieval', 'termIriIndex', 'declaredTargetIndex', 'identityTargetIndex']);
const EDGE_SHAPE_KIND_LIST = Object.freeze(['skosMatchToHubCard', 'declaredCorrespondenceToBaseNode']);
const SUBJECT_SOURCE_KIND_LIST = Object.freeze(['graphLabel']);

const RESOLUTION_LIST = Object.freeze(['specified', 'judged']);
// 'judge' under predicateRule 'categoryTable-v1' is a NAMED, TIME-BOXED non-conformance under RULING §11.7 (a): that
// judge's return shape carries no predicate slot, so the plugin declares a predicateByCategory TABLE over the judge's
// category and the block header stamps the rule. It is stamped, not hidden, so a later judge re-measures; 'judgeSlot-v1'
// (below) is the rule under which the judge names the relation itself.
// ⟪ctdlHub P6⟫ declaredPredicate: each assertion carries its OWN predicate (sourcePredicate), taken VERBATIM, and it must be one
// of the plugin's declared predicateList (the correspondence predicates the plugin's locator table admits). The source asserts it.
const PREDICATE_SOURCE_KIND_LIST = Object.freeze(['column', 'labelTable', 'channelAssertion', 'judge', 'declaredPredicate']);
const PREDICATE_ASSERTED_BY_LIST = Object.freeze(['source', 'labelTable', 'channelAssertion', 'judge']);
const PREDICATE_ASSERTED_BY_BY_SOURCE_KIND = Object.freeze({ column: 'source', labelTable: 'labelTable', channelAssertion: 'channelAssertion', judge: 'judge', declaredPredicate: 'source' });
const PREDICATE_RULE_CATEGORY_TABLE_V1 = 'categoryTable-v1';
// judgeSlot-v1: the judge names the relation itself, in a required predicate slot of its tool schema
// (selectCandidateSchema.js), so no predicateByCategory table is declared (SPEC §9 A11).
const PREDICATE_RULE_JUDGE_SLOT_V1 = 'judgeSlot-v1';
const JUDGE_PREDICATE_RULE_LIST = Object.freeze([PREDICATE_RULE_CATEGORY_TABLE_V1, PREDICATE_RULE_JUDGE_SLOT_V1]);
// the declared system-prompt / rendering variants (RULING §11.1). 'crosswalk' is the shipped text, BYTE-frozen
// so its judgment cache keeps hitting; 'derived' is the retrieval-pool text with its OWN renderer version;
// 'derivedJudgeSlot' is the derived text under its own renderer version, so a judgeSlot-v1 prompt never shares a
// promptHash (and so a cache row) with a categoryTable-v1 one. ⟪lane JEVQ, 2026-10-13⟫ 'derivedJudgeSlotOwningDefinition' is
// derivedJudgeSlot's text with the owning-definition split question (evidenceRenderer.js); derivedJudgeSlot stays registered.
const JUDGE_PROMPT_VARIANT_LIST = Object.freeze(['crosswalk', 'derived', 'derivedJudgeSlot', 'derivedJudgeSlotOwningDefinition', 'rosettaMeaning']);
// OWNING_CONSTRUCT_DEFINITION_VARIANT_LIST — the variants whose split question carries the owning construct's definition, so
// a plugin resolving to one MUST declare owningConstructDefinitionSource, and a plugin resolving to any other must NOT (it
// would be read by nothing). evidenceRenderer's rows say the same in requiresOwningConstructDefinitionSource; the suite
// test-bgJevQuestion asserts the two agree.
const OWNING_CONSTRUCT_DEFINITION_VARIANT_LIST = Object.freeze(['derivedJudgeSlotOwningDefinition']);

// ---------------------------------------------------------------------
// VARIANT_BY_BASIS_AND_PREDICATE_RULE — the ONE place a run's judgePromptVariant is decided (PLAN small phases §3
// B3a, RULINGS round-2 N1 and round-3 K3). Keyed by matchBasis, then by the declared predicateSource.predicateRule;
// a documentary predicate source declares no rule and is keyed by NO_JUDGE_PREDICATE_RULE. The rows are exactly the
// pairs the shipped plugins produce, plus (derived, judgeSlot-v1). An unregistered pair is refused by name at
// registration; there is no wildcard row and no default.
// ---------------------------------------------------------------------
const NO_JUDGE_PREDICATE_RULE = '—';
const VARIANT_BY_BASIS_AND_PREDICATE_RULE = Object.freeze({
	standard: Object.freeze({ [NO_JUDGE_PREDICATE_RULE]: 'crosswalk' }),
	crosswalk: Object.freeze({ [NO_JUDGE_PREDICATE_RULE]: 'crosswalk' }),
	derived: Object.freeze({ [PREDICATE_RULE_CATEGORY_TABLE_V1]: 'derived', [PREDICATE_RULE_JUDGE_SLOT_V1]: 'derivedJudgeSlot' }),
	// ⟪ctdlHub P6⟫ the two declared bases judge nothing (every record is specified or orphan); the documentary variant row is
	// registered so registration resolves one, as it does for standard and crosswalk, and nothing is ever rendered under it
	declaredIdentity: Object.freeze({ [NO_JUDGE_PREDICATE_RULE]: 'crosswalk' }),
	declared: Object.freeze({ [NO_JUDGE_PREDICATE_RULE]: 'crosswalk' }),
	declaredNodeIdentity: Object.freeze({ [NO_JUDGE_PREDICATE_RULE]: 'crosswalk' }),
});

// ---------------------------------------------------------------------
// ⟪lane JEVQ, ruling COPPER_RIVER 2026-10-13⟫ VARIANT_BY_CHOICE_QUESTION_FORM — the split question's FORM is chosen PER BRIDGE.
// A variant named here by VARIANT_BY_BASIS_AND_PREDICATE_RULE has more than one form, so a declaration resolving to it MUST
// declare choiceQuestionFormName, and the form names the variant that renders it. A declaration resolving to any other
// variant must NOT declare one (its variant has one form; the key would be read by nothing). There is no default form: a
// bridge that names none is refused, and no subject ever switches form on its own.
// ---------------------------------------------------------------------
const VARIANT_BY_CHOICE_QUESTION_FORM = Object.freeze({
	derivedJudgeSlot: Object.freeze({ matchingInstructionsState: 'derivedJudgeSlot', owningConstructDefinitionState: 'derivedJudgeSlotOwningDefinition' }),
});
const CHOICE_QUESTION_FORM_NAME_LIST = Object.freeze(Array.from(new Set(Object.keys(VARIANT_BY_CHOICE_QUESTION_FORM).reduce((soFar, variantName) => soFar.concat(Object.keys(VARIANT_BY_CHOICE_QUESTION_FORM[variantName])), []))));

// judgePromptVariantFor — { judgePromptVariant } | { error: text } for a declaration whose matchBasis and
// predicateSource have already passed their own rows
const judgePromptVariantFor = ({ bridgeDeclaration }) => {
	const predicateRule = bridgeDeclaration.predicateSource.predicateRule === undefined ? NO_JUDGE_PREDICATE_RULE : bridgeDeclaration.predicateSource.predicateRule;
	const variantByPredicateRule = VARIANT_BY_BASIS_AND_PREDICATE_RULE[bridgeDeclaration.matchBasis] || {};
	if (!Object.prototype.hasOwnProperty.call(variantByPredicateRule, predicateRule)) {
		return { error: `(matchBasis '${bridgeDeclaration.matchBasis}', predicateRule '${predicateRule}') names no VARIANT_BY_BASIS_AND_PREDICATE_RULE row` };
	}
	const baseVariantName = variantByPredicateRule[predicateRule];
	const variantByForm = VARIANT_BY_CHOICE_QUESTION_FORM[baseVariantName];
	if (variantByForm === undefined) {
		return bridgeDeclaration.choiceQuestionFormName === undefined
			? { judgePromptVariant: baseVariantName }
			: { error: `declares choiceQuestionFormName '${bridgeDeclaration.choiceQuestionFormName}', and its variant '${baseVariantName}' has one form only (VARIANT_BY_CHOICE_QUESTION_FORM names no row for it); remove the key` };
	}
	if (!Object.prototype.hasOwnProperty.call(variantByForm, bridgeDeclaration.choiceQuestionFormName)) {
		return { error: `resolves to '${baseVariantName}', whose split question has forms ${Object.keys(variantByForm).join(', ')}, and declares choiceQuestionFormName ${JSON.stringify(bridgeDeclaration.choiceQuestionFormName)}; declare one of them (per bridge, no default)` };
	}
	return { judgePromptVariant: variantByForm[bridgeDeclaration.choiceQuestionFormName] };
};
// RENDERING_NEVER_NAME_LIST — property names that may never appear in a renderingAllowList on EITHER side,
// refused at declaration time. Measured on the live schema (D0 review §C1/§C2 re-verified by GRANITE_VALLEY
// against GOLD_EVAL_260816): every one is an identifier, contains one, or is the vector itself.
// ⟪hub-neutral bridge lane R3, 2026-10-21⟫ the list is HUB-NEUTRAL: a hub's own identifier properties (TQ's "no
// <hub>Id properties", named once in the hub's bridging declaration as sourceAnchorBlindingNameList) reach every
// bridge to that hub through the composer, inside the bridge's blindingDeclaration. What a bridge blinds it may
// never render: neverRenderedNameListFor joins the two, and both nets (this contract and the renderer) use it.
const RENDERING_NEVER_NAME_LIST = Object.freeze([
	'stableId', 'canonicalKey', 'addressSignature', '_id', '_source', 'parentId',
	'uri', 'propertyUri', 'domainUri', 'anchorUri', 'valueUri', 'rangeUri',
	'propertyKey', 'valueKey', 'domainId', 'propertyNotation', 'valueNotation', 'rangeOptionSetId',
	'rangeClassId', 'qualifierKeys', 'hubName', 'hubVersion', 'role',
	'embedding', 'embedText', 'embedSourceProperty', 'embeddingModelVersion',
	'crossRefs',
	'metaEdId', 'edfiStableId', 'sourceFileRelativePath', 'sourceLineNumber', 'sourceInputName', 'annotationKind',
]);
// neverRenderedNameListFor(blindingDeclaration) → RENDERING_NEVER_NAME_LIST plus every name the bridge blinds. A
// blindingDeclaration that is not a list contributes nothing HERE because its own kind checker refuses it by name.
const neverRenderedNameListFor = (blindingDeclaration) => RENDERING_NEVER_NAME_LIST.concat(Array.isArray(blindingDeclaration) ? blindingDeclaration.filter((oneName) => RENDERING_NEVER_NAME_LIST.indexOf(oneName) === -1) : []);
// ⟪JOB 3, judgeProviderRegistry, 2026-09-07 — THIS LIST IS NOW DERIVED, AND THE COMMENT ABOVE IT WAS WRONG⟫
// It used to read: "the judge's category enum (llmClient CATEGORY_ENUM, MIRRORED as data — llmClient.js is
// UNTOUCHED in this order per TQ)". Both halves had gone stale. The "UNTOUCHED per TQ" was provenance from
// an EARLIER order; JOBS 0, 1 and 2 of the judge provider registry have each since edited llmClient.js. And
// "MIRRORED as data" described the defect rather than a design: this was a HAND-RESTATED copy of the judge's
// category enum, used at :820-832 to REFUSE a plugin whose predicateByCategory does not name exactly these
// members, and NOTHING checked it against the contract it mirrored. (Those line numbers are POST-EDIT: the
// refusal sat at :778-788 before this comment block was added above it, and citing where it used to be
// would send the next reader forty lines short of it.)
//
// ⟪WHY A MIRROR HERE WAS DANGEROUS AND NOT MERELY UNTIDY⟫ Found by COBALT_ANCHOR during JOB 2's prose pass
// (DEVLOG-judgeProviderRegistry-090726.md, "A LIVE, UNGATED MIRROR OF THE CATEGORY ENUM"). If
// SELECT_CATEGORY_ENUM gained a pick category, confidenceBandTable.js — twenty lines away, same directory —
// would refuse to load, loudly and correctly, while THIS file would silently keep demanding the old three
// and would REJECT a plugin that named the new one, reporting it as "not a judge category". Two modules, one
// directory, one derived and one mirrored, with no gate between them.
//
// THE FIX FOLLOWS confidenceBandTable.js:20-25 EXACTLY, because that module already had this right: DERIVE
// the list from the single source, keep the locally-declared set only as a LOAD-TIME ASSERTION, and THROW at
// load when the two disagree. The distinction that matters is which one the refusals consult. The old list
// was consulted BY THE REFUSALS, so drift was silent and a plugin paid for it. REVIEWED_JUDGE_CATEGORY_LIST
// below is consulted by NOTHING except the check on the next line, so drift is loud: adding a category to
// the contract stops this file loading until somebody has thought about what the new category means for
// every plugin's predicateByCategory table. That review is the point; a silent widening would let a category
// reach the edge builder with no SKOS predicate, which is the exact failure this contract exists to prevent.
const JUDGE_ABSTAIN_CATEGORY = 'none';
const JUDGE_CATEGORY_LIST = Object.freeze(
	SELECT_CATEGORY_ENUM.filter((oneCategory) => oneCategory !== JUDGE_ABSTAIN_CATEGORY),
);
// The pick-only categories this contract's predicateByCategory rule was REVIEWED against, on 2026-09-07.
// Not a source of truth and never read by a refusal — the load-time check below is its ONLY reader.
const REVIEWED_JUDGE_CATEGORY_LIST = Object.freeze(['strong', 'moderate', 'weakButReal']);
if (JUDGE_CATEGORY_LIST.join(',') !== REVIEWED_JUDGE_CATEGORY_LIST.join(',')) {
	throw new Error(
		`${moduleName} REFUSED AT LOAD: the judge's pick-only categories derived from SELECT_CATEGORY_ENUM ` +
			`(${JUDGE_CATEGORY_LIST.join(', ')}) disagree with the set predicateByCategory was reviewed against ` +
			`(${REVIEWED_JUDGE_CATEGORY_LIST.join(', ')}). A judge category with no SKOS predicate would reach ` +
			`the edge builder and be defaulted, which is the failure this contract exists to prevent. Decide ` +
			`what the new category means for every plugin's predicateByCategory table, then update ` +
			`REVIEWED_JUDGE_CATEGORY_LIST here. Refused by name rather than silently widened.`,
	);
}
const LABEL_DISPOSITION_LIST = Object.freeze(['predicate', 'tentative', 'refused', 'sentinelOnly']);
// TUPLE_RANGE_FIELD_LIST (W-B-14, V1-C34; campaign P3 2026-10-06): the three mutually exclusive range properties a hub card
// carries, READ from the hub vocabulary, never retyped. The tuple list named 'range', which no card has ever carried (it is
// the address-signature SLOT the three fold into, a hash input): a plugin mapping it would have filtered every pool empty.
const TUPLE_RANGE_FIELD_LIST = Object.freeze([
	vocabularyLib.CANONICAL_ADDRESS_PROPERTIES.RANGE_OPTION_SET_ID,
	vocabularyLib.CANONICAL_ADDRESS_PROPERTIES.RANGE_CLASS_ID,
	vocabularyLib.CANONICAL_ADDRESS_PROPERTIES.RANGE_DATATYPE,
]);
// ⟪ctdlHub P6⟫ termIri: the join field of declared identity ONLY (a term card's IRI); no other basis may name it
const TUPLE_FIELD_LIST = Object.freeze(['canonicalKey', 'domainId', 'propertyKey', ...TUPLE_RANGE_FIELD_LIST, 'valueKey', 'qualifierKeys']);
// ⟪ctdlHub P6⟫ JOIN_ONLY_TUPLE_FIELD_LIST — a field a tupleFieldColumnMap may name as its JOIN key but that no hub card's tuple
// carries (termIri: the term card's IRI). DECLARABLE_TUPLE_FIELD_LIST is what a declaration may name and what the match fields read.
const JOIN_ONLY_TUPLE_FIELD_LIST = Object.freeze(['termIri']);
const DECLARABLE_TUPLE_FIELD_LIST = Object.freeze(TUPLE_FIELD_LIST.concat(JOIN_ONLY_TUPLE_FIELD_LIST));
// a tuple field name that is NOT a card field, with why — refused by name before the generic "not a tuple field"
const RETIRED_TUPLE_FIELD_REASON_BY_NAME = Object.freeze({
	range: `'range' is not a card field; it is the address-signature slot. Name the card's range property: one of ${TUPLE_RANGE_FIELD_LIST.join(' | ')}`,
});
const TUPLE_LIST_FIELD_LIST = Object.freeze(['qualifierKeys']); // compared as sorted lists; re-widened at the read boundary
const SOURCE_KIND_LIST = Object.freeze(['document', 'forgedGraph']);
const CHANNEL_TIER_LIST = Object.freeze(['property', 'value']);
const CHANNEL_DISPOSITION_LIST = Object.freeze(['walk', 'refuseByNameAndCount']);
const COLUMN_CLASSIFICATION_LIST_NAME_LIST = Object.freeze([
	'subjectIdentityColumnList',
	'tupleFieldColumnList',
	'sourceLabelColumnList',
	'carriedRecordColumnList',
	'evidenceOnlyColumnList',
	'consistencyCheckColumnList',
	'ignoredColumnList',
]);
const EVIDENCE_REFERENCE_LIST_NAME_LIST = Object.freeze(['evidenceOnlyColumnList', 'carriedRecordColumnList', 'sourceLabelColumnList']);
const SUBJECT_IDENTITY_KIND_LIST = Object.freeze(['columnTuple', 'forgedNode']);
const CONSISTENCY_DISPOSITION_LIST = Object.freeze(['refuse', 'report']);
const SEGMENT_RULE_APPLIES_TO_LIST = Object.freeze(['entity', 'segment', 'lastSegment']);
const SEGMENT_RULE_ACTION_LIST = Object.freeze(['stripSuffix', 'stripPrefix', 'invertDescriptor']);
const EVIDENCE_HOOK_NAME_LIST = Object.freeze(['nominate', 'walkEvidence', 'globalGuidance']);
// exactly the `config` keys build.js composes (SPEC §3.3; [code fact] build.js bridgeOnePairing config block)
const RUN_CONFIG_KEY_LIST = Object.freeze([
	// ⟪odite DR⟫ the RECIPE's statement of the pairing kind (recipe-bridge-expansion.js writes it into params for a citations[]
	// entry); absent = a hub pairing. pairingKindRunRefusal compares it with the plugin's own declaration.
	'pairingKind',
	'limit',
	'offset',
	// ⟪2026-09-10, WORKORDER-namedSubjectSet-091026⟫ subjectStableIdList — the NAMED SUBJECT SET, an operator
	// narrowing that names exactly which subjects to judge. It travels as run config, beside limit/offset,
	// because it is a property of THE RUN and not of the plugin: a plugin's own narrowing is
	// subjectSource.scopeStableIdListPath, which lives inside the content-addressed declaration and moves every
	// block id when it changes. Confusing the two is how an evaluation set becomes part of a standard's identity.
	'subjectStableIdList',
	'sourceStandard',
	'sourceStandardName',
	'sourceVersion',
	'hubVersion',
	// ⟪ctdlHub P5⟫ the target hub's declared standardName (= its cards' hubName, invariant I12), composed by build.js from
	// the hub bundle's parserDescriptor exactly as sourceStandardName is from the source's; the reader reads ONLY this hub
	'hubStandardName',
	'pairWith',
	'pairWithVersion',
	'familyStandards',
	// ⟪Build 22 part 2, D18⟫ the stored refIds of the source's and the hub's base blocks (build.js baseBlockRefIdByToken), frozen into a
	// re-judged block's header and compared on replay; and the bridges whose changed base the operator confirmed (judgedBaseRecord.js)
	'sourceBaseBlockRefId',
	'hubBaseBlockRefId',
	'confirmJudgedBaseChangeBridgeNameList',
]);
// what run returns (SPEC §5.9) — MIRRORED as data in interfaces.js COMPONENT_SHAPES.bridgeMaker.run.resultKeys (BR-140)
const RUN_REPORT_RESULT_KEYS = Object.freeze([
	'inGraph',
	'bridge',
	'applyLabel',
	'producer',
	'decisionBlock',
	'blocks',
	'edgesWritten',
	'counts',
	'generation',
	'rendererVersion',
	'mode',
	'sssomExportPath',
	'note',
	// W-B-10 (V1-C13, 2026-10-06): build.js reads both and refuses a block without harvestEdgeTypeList; they are
	// composed in bridge-framework.js's runReportFor, outside the producer's literal (the find-text reason stated there)
	'loadedConservationSummary',
	'harvestEdgeTypeList',
]);
// RUN_REPORT_OPTIONAL_RESULT_KEYS — keys a run report carries ONLY when the bridge declares them: present iff declared,
// never null (Phase 7 rule). W-B-10, 2026-10-06.
const RUN_REPORT_OPTIONAL_RESULT_KEYS = Object.freeze(['subjectDiscriminator']);
// the walk assertion's forbidden keys — a plugin cannot set what the framework derives (BR-022)
const WALK_ASSERTION_FORBIDDEN_KEY_LIST = Object.freeze(['resolution', 'confidence', 'matchBasis', 'mappingMethod', 'objectStableId', 'stableId', 'cardStableId']);
const WALK_ASSERTION_KEY_LIST = Object.freeze([
	'channelKey',
	'subjectIdentity',
	'rawTargetList',
	'tupleFieldValues',
	'sourcePredicate',
	'sourceLabelByColumn',
	'sourceNoteByColumn',
	'carriedRecord',
	'evidence',
	'sourceLocator',
]);
const CHANNEL_REPORT_KEY_LIST = Object.freeze(['rowsRead', 'assertionsYielded', 'sentinelDropped', 'malformedRows', 'valueTierRows']);

// ---------------------------------------------------------------------
// FORBIDDEN SUBSTRATE — a plugin file that requires or defines any of these is refused at registration
// (SPEC §4.2 "struck, deliberately"; BR-111; HARVEST R-H12)
// ---------------------------------------------------------------------
const FORBIDDEN_REQUIRE_LIST = Object.freeze([
	'neo4j-driver',
	'sqlite',
	'better-sqlite3',
	'lib/decision-store',
	'lib/judgment-cache',
	'lib/match-forensics',
	'bridge-maker/lib/llmClient',
	'debugJudge',
	'@anthropic-ai/',
	'lib/embedding/',
	'lib/vector-store/',
	'lib/replay/',
]);
const FORBIDDEN_FUNCTION_NAME_LIST = Object.freeze(['resolveTarget', 'writeEdge', 'openDriver', 'rerank']);
const FORBIDDEN_SOURCE_TOKEN_LIST = Object.freeze(['addressSignature', 'HubReference', 'MERGE ', 'CREATE ', 'session.run']);

// ---------------------------------------------------------------------
// ⟪ctdlHub P5; SCARLET_ARROW ruling A⟫ BRIDGE_TARGET_CONTRACT — the hub a plugin maps toward, in a SIBLING export
// (module.exports.bridgeTarget), never inside bridgeDeclaration: the declaration is content-addressed into every decision
// block (declarationDigest, pluginRegistry), so a key added there would re-key every bridge block. header.hubName already
// records the hub in each block. Checked at run against the recipe pairing's hub.
// ⟪hub-neutral bridge lane R4, 2026-10-21⟫ judgeWording { toolCandidateNoun }: the hub's words for the judge, copied by the
// composer from hubBridging.judgeWording. HERE and not in the declaration for the same reason as targetHub: it reaches the
// judge's tool text (and so judgeToolSchemaSha256 and the cache key) by render, never the declarationDigest. Required: a plugin
// that states no noun is refused by name, never rendered with some hub's word.
// ---------------------------------------------------------------------
// ⟪odite DR, 2026-12-01; DEVLOG-DR.md⟫ PAIRING KINDS. A plugin that states no pairingKind is a HUB pairing (every plugin written
// before DR, byte-unchanged). 'citation' is a declared citation to a named NON-hub standard's base nodes: targetHub then names
// that STANDARD (the recipe expansion's plumbing slot; DEVLOG-DR.md holds the grep of every reader of it), there is no hub half,
// so judgeWording is null, and the run admits it only with matchBasis 'declared' (pairingKindRunRefusal below).
const CITATION_PAIRING_KIND = 'citation';
const PAIRING_KIND_LIST = Object.freeze([CITATION_PAIRING_KIND]);
const BRIDGE_TARGET_CONTRACT = Object.freeze({
	targetHub: Object.freeze({ required: true, kind: 'lowercaseString' }),
	judgeWording: Object.freeze({ required: true, kind: 'judgeWording' }),
	pairingKind: Object.freeze({ optional: true, kind: 'closedValue', allowedValueList: PAIRING_KIND_LIST }),
});
const BRIDGE_TARGET_KEY_LIST = Object.freeze(Object.keys(BRIDGE_TARGET_CONTRACT));

// validateBridgeTarget — null when the sibling export conforms; else the refusal, by name
const validateBridgeTarget = ({ bridgeTarget } = {}) => {
	if (!isPlainObject(bridgeTarget)) {
		return refuse.byName({ moduleName, what: `bridgeTarget is ${bridgeTarget === null ? 'null' : `a ${typeof bridgeTarget}`}`, where: 'a plugin file exports bridgeTarget = { targetHub: <the hub standard token> } beside bridgeDeclaration and bridgeHooks' });
	}
	const unknownBridgeTargetPropertyName = Object.keys(bridgeTarget).find((oneName) => BRIDGE_TARGET_KEY_LIST.indexOf(oneName) === -1);
	if (unknownBridgeTargetPropertyName !== undefined) {
		return refuse.byName({ moduleName, what: `bridgeTarget carries unknown key '${unknownBridgeTargetPropertyName}'`, where: `BRIDGE_TARGET_CONTRACT names ${listAsText(BRIDGE_TARGET_KEY_LIST)}` });
	}
	const faultReason = KIND_CHECKER_REGISTRY[BRIDGE_TARGET_CONTRACT.targetHub.kind](bridgeTarget.targetHub, BRIDGE_TARGET_CONTRACT.targetHub);
	if (faultReason) {
		return refuse.byName({ moduleName, what: `bridgeTarget.targetHub ${faultReason}`, where: 'the hub standard token the recipe pairs this bridge with (recipe.bridges[].hub), lowercase as every recipe token is' });
	}
	if (Object.prototype.hasOwnProperty.call(bridgeTarget, 'pairingKind')) {
		const pairingKindReason = KIND_CHECKER_REGISTRY.closedValue(bridgeTarget.pairingKind, { contractEntry: BRIDGE_TARGET_CONTRACT.pairingKind, propertyName: 'pairingKind' });
		if (pairingKindReason) {
			return refuse.byName({ moduleName, what: `bridgeTarget.pairingKind ${pairingKindReason}`, where: `absent for a hub pairing; one of ${listAsText(PAIRING_KIND_LIST)} otherwise` });
		}
		// a citation has no hub half, so no judge words: null, never a borrowed hub's wording (it judges nothing)
		if (bridgeTarget.judgeWording !== null) {
			return refuse.byName({ moduleName, what: `bridgeTarget.judgeWording is ${JSON.stringify(bridgeTarget.judgeWording)} on a '${bridgeTarget.pairingKind}' pairing`, where: 'a citation pairing states judgeWording null: there is no hub and nothing is judged' });
		}
		return null;
	}
	const wordingReason = KIND_CHECKER_REGISTRY[BRIDGE_TARGET_CONTRACT.judgeWording.kind](bridgeTarget.judgeWording, BRIDGE_TARGET_CONTRACT.judgeWording);
	if (wordingReason) {
		return refuse.byName({ moduleName, what: `bridgeTarget.judgeWording ${wordingReason}`, where: 'the target hub\'s words for the judge (hubBridging.judgeWording); the composer copies them, a plugin file states them' });
	}
	return null;
};

// ---------------------------------------------------------------------
// BRIDGE_DECLARATION_CONTRACT — one row per key, kind-checked by the registry below
// ---------------------------------------------------------------------
const BRIDGE_DECLARATION_CONTRACT = Object.freeze({
	bridgeName: Object.freeze({ required: true, kind: 'lowerCamelString' }),
	standardKey: Object.freeze({ required: true, kind: 'lowercaseString' }),
	pluginVersion: Object.freeze({ required: true, kind: 'nonEmptyString' }),
	producerKind: Object.freeze({ required: true, kind: 'closedValue', allowedValueList: PRODUCER_KIND_LIST }),
	// OPT-IN (Phase 7, TQ 2026-08-29). The tail appended after the producer suffix so two plugins sharing
	// BOTH a standard pair AND a producerKind can compose DISTINCT relationship subjects. Absent means no
	// discriminator, which is today's behaviour exactly — four of the five shipped plugins declare nothing
	// and are unaffected.
	//
	// `optional: true` IS THE PRESENCE MODE, AND IT IS NOT A SYNONYM FOR `required: false`. CODE FACT: the
	// walk below reads `presentIff`, `basisConditional` and `optional`; it has NEVER read `required`, which
	// the other rows carry decoratively. A row written `required: false` alone would therefore fall through
	// to the "missing required key" refusal and make this key MANDATORY — refusing the four other shipped
	// plugins at registration. That is why this row does not restate `required` at all: naming a field the
	// walk ignores, on the one row whose whole point is that absence is legal, would be the most misleading
	// place in the file to put it. (The inert `required` field is DOCKETED, not fixed here.)
	subjectDiscriminator: Object.freeze({ optional: true, kind: 'subjectDiscriminator' }),
	// ⟪odite DR⟫ absent = a hub pairing (every declaration before DR, so no existing digest moves); 'citation' = composed from a
	// standard facet's pairByCitationToken row (bridgeComposer.js). Content-addressed, so a citation's frozen block says what it is.
	pairingKind: Object.freeze({ optional: true, kind: 'closedValue', allowedValueList: PAIRING_KIND_LIST }),
	matchBasis: Object.freeze({ required: true, kind: 'closedValue', allowedValueList: MATCH_BASIS_LIST }),
	// basisConditional: presence is ruled by SOURCE_ACQUISITION_REGISTRY[matchBasis]'s required/forbidden lists,
	// checked in one pass BEFORE the kind walk. matchBasis is validated earlier in contract order, so the row is
	// known by the time these are reached.
	mappingProvider: Object.freeze({ required: false, basisConditional: true, kind: 'mappingProvider' }),
	sourceCuriePrefix: Object.freeze({ required: true, kind: 'curiePrefix' }),
	subjectCuriePrefix: Object.freeze({ required: true, kind: 'nonEmptyString' }),
	// ⟪ctdlHub P6⟫ the OTHER CURIE prefixes a source's subject stableIds carry, when they carry more than one (CTDL concepts:
	// financialAid:, support:). Plain-optional: absent, every subject begins with subjectCuriePrefix, as before.
	additionalSubjectCuriePrefixList: Object.freeze({ optional: true, kind: 'curiePrefixList' }),
	sourceChannelList: Object.freeze({ required: true, kind: 'sourceChannelList' }),
	subjectIdentity: Object.freeze({ required: true, kind: 'subjectIdentity' }),
	tupleFieldColumnMap: Object.freeze({ required: false, basisConditional: true, kind: 'tupleFieldColumnMap' }),
	predicateSource: Object.freeze({ required: true, kind: 'predicateSource' }),
	// ⟪ctdlHub P6⟫ the namespace expansion rule of a declared bridge, as DATA (R-7): how a raw target the source wrote resolves to
	// a base node of the target standard. ⟪zeroBacklog lane C⟫ For declared identity, how a subject's term key maps to a term card's
	// termIri, and which keys are the hub's at all. Its presence is the acquisition row's declaredTargetRuleListPresence (required on
	// 'declared' and 'declaredIdentity', forbidden on every other basis) and its rule kinds the row's declaredTargetRuleKindList,
	// both checked in validateBridgeDeclaration's cross-key rules, so the walk treats it as optional.
	declaredTargetRuleList: Object.freeze({ optional: true, kind: 'declaredTargetRuleList' }),
	subjectSource: Object.freeze({ required: false, basisConditional: true, kind: 'subjectSource' }),
	candidateRetrieval: Object.freeze({ required: false, basisConditional: true, kind: 'candidateRetrieval' }),
	renderingAllowList: Object.freeze({ required: false, basisConditional: true, kind: 'renderingAllowList' }),
	judgePromptVariant: Object.freeze({ required: false, basisConditional: true, kind: 'judgePromptVariant' }),
	// ⟪lane JEVQ⟫ where the owning construct's definition is read (owningConstructDefinition.js). Its presence is ruled by the
	// resolved variant (OWNING_CONSTRUCT_DEFINITION_VARIANT_LIST, cross-key rule below), so the walk treats it as optional.
	owningConstructDefinitionSource: Object.freeze({ optional: true, kind: 'owningConstructDefinitionSource' }),
	// ⟪lane JEVQ, ruling COPPER_RIVER⟫ the split question's form, per bridge. Its presence is ruled by the base variant
	// (VARIANT_BY_CHOICE_QUESTION_FORM, in judgePromptVariantFor), so the walk treats it as optional.
	choiceQuestionFormName: Object.freeze({ optional: true, kind: 'choiceQuestionFormName' }),
	// REQUIRED iff predicateSource.predicateRule is categoryTable-v1, FORBIDDEN otherwise: under judgeSlot-v1 the judge
	// names the relation and a table would be read by nothing; a documentary source declares no rule at all.
	predicateByCategory: Object.freeze({ required: false, kind: 'predicateByCategory', presentIff: Object.freeze({ key: 'predicateSource', member: 'predicateRule', value: PREDICATE_RULE_CATEGORY_TABLE_V1 }) }),
	mappingTool: Object.freeze({ required: false, basisConditional: true, kind: 'mappingTool' }),
	evidenceColumnMap: Object.freeze({ required: true, kind: 'evidenceColumnMap' }),
	consistencyCheckColumnList: Object.freeze({ required: true, kind: 'consistencyCheckColumnList' }),
	segmentNormalisationRuleList: Object.freeze({ required: true, kind: 'segmentNormalisationRuleList' }),
	remodelTableRef: Object.freeze({ required: true, kind: 'stringOrNull' }),
	classSideRemodelTable: Object.freeze({ required: true, kind: 'classSideRemodelTable' }),
	blindingDeclaration: Object.freeze({ required: true, kind: 'stringList' }),
	// the IN-RUN identifier scan over everything the judge is shown (promptIdentifierScan.js; SPEC §9 A19). Plain-optional:
	// absent, nothing is scanned and the run is unchanged. Its checker is a shape check only.
	promptIdentifierScan: Object.freeze({ optional: true, kind: 'promptIdentifierScan' }),
	// ⟪zeroBacklog B2, ruling Q-Z10⟫ the TARGET hub's rule for its own identifiers cited in its card prose, rewritten in every rendered
	// CANDIDATE value (renderedProseIdentifierRule.js). Plain-optional: the composer writes it only when the hub declares one, so a
	// bridge to a hub that declares null carries no key and its declarationDigest cannot move. Per HUB, so it is not in
	// DERIVED_PLUGIN_PER_STANDARD_KEY_LIST.
	renderedProseIdentifierRule: Object.freeze({ optional: true, kind: 'renderedProseIdentifierRule' }),
	// the judge's configuration and each judged record's rationale, frozen into the block (SPEC §9 A12; PLAN small phases §3
	// B2). Plain-optional, and `true` is its only value: absent is the one way to say no, so there is no second spelling of it.
	blockRecordsJudgeConfig: Object.freeze({ optional: true, kind: 'closedValue', allowedValueList: Object.freeze([true]) }),
	// each subject judged once per partition of its instances, the partition read from a declared, checksummed file
	// (judgmentPartition.js; phase B4p, 2026-09-28). Plain-optional: absent, each subject is one judgment unit, as before.
	judgmentPartition: Object.freeze({ optional: true, kind: 'judgmentPartition' }),
	// each judged subject's instances, read through a declared edge and frozen with its record, for the materialiser to
	// write one edge per instance (materialisationFanout.js; phase B4a, 2026-09-28; the writing is B4b's). Plain-optional:
	// absent, no record carries the list.
	materialisationFanout: Object.freeze({ optional: true, kind: 'materialisationFanout' }),
	evidenceHooksDeclared: Object.freeze({ required: true, kind: 'evidenceHooksDeclared' }),
	// CONDITIONAL presence (RULING BR4): REQUIRED iff evidenceHooksDeclared.globalGuidance === true, FORBIDDEN (refused
	// by name) when it is false — not a default, a conditional requirement; SPEC §10.1 as printed (hook false, no key) validates
	globalGuidanceList: Object.freeze({ required: false, kind: 'stringList', presentIff: Object.freeze({ key: 'evidenceHooksDeclared', member: 'globalGuidance', value: true }) }),
	compatibilityDeclarationList: Object.freeze({ required: true, kind: 'compatibilityDeclarationList' }),
});

// DERIVED_PLUGIN_PER_STANDARD_KEY_LIST — the declaration keys in which two derived plugins of ONE recipe may legitimately
// differ (W-B-5, V1-C07/V1-S78, campaign P3 2026-10-06). Every OTHER key must be canonically identical across the derived
// plugins a recipe runs (test-bgSiblingDeclarations), so an opt-in one sibling predates (Ed-Fi lacked
// blockRecordsJudgeConfig and promptIdentifierScan) is a named red, not an unnoticed drift. A dotted name relaxes ONE
// member of an object-valued key; the rest of that object must still agree.
const DERIVED_PLUGIN_PER_STANDARD_KEY_LIST = Object.freeze([
	'bridgeName', 'standardKey', 'sourceCuriePrefix', 'subjectCuriePrefix', 'subjectSource', 'candidateRetrieval', 'renderingAllowList',
	'blindingDeclaration', 'evidenceHooksDeclared', 'globalGuidanceList', 'materialisationFanout', 'judgmentPartition',
	'promptIdentifierScan.identifierListPath',
	// ⟪lane JEVQ⟫ each standard says where ITS owning constructs are defined, or that they are not; and (ruling COPPER_RIVER)
	// which form its split question takes, and so which variant renders it
	'owningConstructDefinitionSource', 'choiceQuestionFormName', 'judgePromptVariant',
]);

const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0;
// walkChannelListOf — the declared WALK channels that carry a classification (the table walk validates
// sourceChannelList BEFORE every key that references it, so an unlisted/invalid list here is already refused;
// this reads the validated list — no default is manufactured, an invalid list yields no channels)
// walkChannelListOf — the walk channels whose columnClassification is COMPLETE (all seven lists present and
// well-formed); a channel that is not yet valid is invisible to the cross-key checks and is refused by the
// sourceChannelList checker itself, so no consumer below needs an `|| []` for an absent list (BG-NOSUB)
const walkChannelListOf = (bridgeDeclaration) => (Array.isArray(bridgeDeclaration.sourceChannelList) ? bridgeDeclaration.sourceChannelList : []).filter((oneChannel) => isPlainObject(oneChannel) && oneChannel.disposition === 'walk' && isPlainObject(oneChannel.columnClassification) && columnClassificationReason(oneChannel.columnClassification, String(oneChannel.channelKey)) === '');
const isStringList = (value) => Array.isArray(value) && value.every((oneEntry) => typeof oneEntry === 'string');
const isUrl = (value) => typeof value === 'string' && /^https?:\/\/[^\s]+$/.test(value);
const listAsText = (list) => list.join(', ');

const closedValueReason = (value, allowedValueList, whatName) =>
	allowedValueList.indexOf(value) !== -1 ? '' : `${whatName} '${value}' is not one of: ${listAsText(allowedValueList)}`;

const labelTableReason = (table) => {
	if (!isPlainObject(table)) {
		return `table must be an object sourceLabel → { disposition, ... } (got ${JSON.stringify(table)})`;
	}
	const labelList = Object.keys(table);
	for (let labelIndex = 0; labelIndex < labelList.length; labelIndex++) {
		const oneLabel = labelList[labelIndex];
		const oneRow = table[oneLabel];
		if (!isPlainObject(oneRow)) {
			return `table['${oneLabel}'] is not an object`;
		}
		const dispositionReason = closedValueReason(oneRow.disposition, LABEL_DISPOSITION_LIST, `table['${oneLabel}'].disposition`);
		if (dispositionReason) {
			return dispositionReason;
		}
		const rowKeyList = Object.keys(oneRow);
		if (oneRow.disposition === 'predicate') {
			if (SKOS_PREDICATES.indexOf(oneRow.predicate) === -1) {
				return `table['${oneLabel}'].predicate '${oneRow.predicate}' is not a SKOS_PREDICATES member (${listAsText(SKOS_PREDICATES)}); an OWL predicate is never accepted`;
			}
			if (rowKeyList.length !== 2) {
				return `table['${oneLabel}'] with disposition 'predicate' carries exactly { disposition, predicate } (got ${listAsText(rowKeyList)})`;
			}
		} else if (oneRow.disposition === 'tentative') {
			if (SKOS_PREDICATES.indexOf(oneRow.predicateIfPicked) === -1) {
				return `table['${oneLabel}'].predicateIfPicked '${oneRow.predicateIfPicked}' is not a SKOS_PREDICATES member (${listAsText(SKOS_PREDICATES)})`;
			}
			if (rowKeyList.length !== 2) {
				return `table['${oneLabel}'] with disposition 'tentative' carries exactly { disposition, predicateIfPicked } (got ${listAsText(rowKeyList)})`;
			}
		} else if (oneRow.disposition === 'refused') {
			if (!isNonEmptyString(oneRow.reason) || rowKeyList.length !== 2) {
				return `table['${oneLabel}'] with disposition 'refused' carries exactly { disposition, reason (non-empty) }`;
			}
		} else if (rowKeyList.length !== 1) {
			return `table['${oneLabel}'] with disposition 'sentinelOnly' carries only { disposition }`;
		}
	}
	return '';
};

const columnClassificationReason = (columnClassification, channelKey) => {
	if (!isPlainObject(columnClassification)) {
		return `channel '${channelKey}' columnClassification must be an object of the seven lists (${listAsText(COLUMN_CLASSIFICATION_LIST_NAME_LIST)})`;
	}
	const unknownName = Object.keys(columnClassification).find((oneName) => COLUMN_CLASSIFICATION_LIST_NAME_LIST.indexOf(oneName) === -1);
	if (unknownName !== undefined) {
		return `channel '${channelKey}' columnClassification carries unknown list '${unknownName}'`;
	}
	for (let listIndex = 0; listIndex < COLUMN_CLASSIFICATION_LIST_NAME_LIST.length; listIndex++) {
		const oneListName = COLUMN_CLASSIFICATION_LIST_NAME_LIST[listIndex];
		if (!isStringList(columnClassification[oneListName])) {
			return `channel '${channelKey}' columnClassification.${oneListName} must be a list of strings (absent is absent — declare [] to say "none")`;
		}
	}
	// a column in TWO lists is a double classification
	const seen = {};
	for (let listIndex = 0; listIndex < COLUMN_CLASSIFICATION_LIST_NAME_LIST.length; listIndex++) {
		const oneListName = COLUMN_CLASSIFICATION_LIST_NAME_LIST[listIndex];
		const columnList = columnClassification[oneListName];
		for (let columnIndex = 0; columnIndex < columnList.length; columnIndex++) {
			const oneColumn = columnList[columnIndex];
			if (seen[oneColumn]) {
				return `channel '${channelKey}' column '${oneColumn}' is classified twice (${seen[oneColumn]} and ${oneListName}); every column is in EXACTLY ONE list`;
			}
			seen[oneColumn] = oneListName;
		}
	}
	return '';
};

const classifiedColumnSetFor = (columnClassification) => {
	const columnSet = new Set();
	COLUMN_CLASSIFICATION_LIST_NAME_LIST.forEach((oneListName) => {
		columnClassification[oneListName].forEach((oneColumn) => columnSet.add(oneColumn));
	});
	return columnSet;
};

// the per-kind predicateSource validators — a registry, never a branch on kind (BG-COMPOSE c)
const tableKindValidator = (value, { walkChannelList }) => {
	if (!isNonEmptyString(value.column)) {
		return `kind '${value.kind}' needs a column`;
	}
	if (!walkChannelList.some((oneChannel) => oneChannel.columnClassification.sourceLabelColumnList.indexOf(value.column) !== -1)) {
		return `predicateSource.column '${value.column}' is not classified in any walk channel's sourceLabelColumnList`;
	}
	if (value.table === undefined) {
		return `kind '${value.kind}' needs a table`;
	}
	return labelTableReason(value.table);
};
const PREDICATE_SOURCE_KIND_VALIDATOR_REGISTRY = Object.freeze({
	column: tableKindValidator,
	labelTable: tableKindValidator,
	channelAssertion: (value) => {
		if (SKOS_PREDICATES.indexOf(value.predicate) === -1) {
			return `channelAssertion predicate '${value.predicate}' is not a SKOS_PREDICATES member`;
		}
		if (!isPlainObject(value.assertedBy) || !isNonEmptyString(value.assertedBy.documentName) || !isNonEmptyString(value.assertedBy.citation)) {
			return `channelAssertion needs assertedBy: { documentName, citation } — a source-attributed claim with a citation, not a producer constant`;
		}
		if (value.table !== undefined || value.column !== undefined) {
			return `channelAssertion carries no table and no column`;
		}
		return '';
	},
	// judge — the JUDGE names the relation, through the plugin's declared predicateByCategory table over the
	// judge's category (RULING §11.7 (a)). The kind carries NO column and NO table of its own: the table is the
	// separate declaration key predicateByCategory, validated by its own kind checker, so the SSSOM comment and
	// the block header can stamp the rule by name.
	// declaredPredicate — each assertion's own sourcePredicate, verbatim, admitted only from the declared predicateList (a
	// predicate outside it refuses the RUN by name, never coerced), with the source document cited
	declaredPredicate: (value) => {
		if (!isStringList(value.predicateList) || value.predicateList.length === 0 || value.predicateList.some((onePredicate) => !/^[a-z][A-Za-z0-9]*:[A-Za-z][A-Za-z0-9]*$/.test(onePredicate))) {
			return `declaredPredicate needs predicateList: a non-empty list of CURIEs (owl:equivalentClass, skos:narrowMatch, …), each kept verbatim`;
		}
		if (!isPlainObject(value.assertedBy) || !isNonEmptyString(value.assertedBy.documentName) || !isNonEmptyString(value.assertedBy.citation)) {
			return `declaredPredicate needs assertedBy: { documentName, citation } — the published source of the assertions`;
		}
		const extra = Object.keys(value).filter((oneName) => ['kind', 'predicateList', 'assertedBy'].indexOf(oneName) === -1);
		return extra.length ? `kind 'declaredPredicate' carries unknown key '${extra[0]}'; the shape is exactly { kind, predicateList, assertedBy }` : '';
	},
	judge: (value) => {
		if (value.table !== undefined || value.column !== undefined || value.predicate !== undefined) {
			return `kind 'judge' carries no column, no table and no predicate — the relation comes from the judge, through the declaration's predicateByCategory table (predicateRule '${PREDICATE_RULE_CATEGORY_TABLE_V1}') or its own predicate slot (predicateRule '${PREDICATE_RULE_JUDGE_SLOT_V1}')`;
		}
		if (JUDGE_PREDICATE_RULE_LIST.indexOf(value.predicateRule) === -1) {
			return `kind 'judge' must declare predicateRule by name, one of ${listAsText(JUDGE_PREDICATE_RULE_LIST)} (got ${JSON.stringify(value.predicateRule)}) — the rule is NAMED in the block header so a run under one rule is never silently compared with a run under the other (RULING §11.7 (a); SPEC §9 A11)`;
		}
		const extra = Object.keys(value).filter((oneName) => oneName !== 'kind' && oneName !== 'predicateRule');
		return extra.length ? `kind 'judge' carries unknown key '${extra[0]}'; the shape is exactly { kind, predicateRule }` : '';
	},
});

// the per-kind subjectIdentity validators — a registry, never a branch on kind (BG-COMPOSE c)
const SUBJECT_IDENTITY_KIND_VALIDATOR_REGISTRY = Object.freeze({
	columnTuple: (value, { bridgeDeclaration }) => {
		if (!isStringList(value.columnList) || value.columnList.length === 0) {
			return `columnTuple needs a non-empty columnList`;
		}
		const walkChannelList = walkChannelListOf(bridgeDeclaration);
		const outside = value.columnList.find((oneColumn) => !walkChannelList.some((oneChannel) => oneChannel.columnClassification.subjectIdentityColumnList.indexOf(oneColumn) !== -1));
		return outside !== undefined ? `columnList names '${outside}', which no walk channel classifies in subjectIdentityColumnList` : '';
	},
	forgedNode: (value) => (value.property === 'stableId' ? '' : `forgedNode subject identity property must be 'stableId' (got ${JSON.stringify(value.property)})`),
});

// ---------------------------------------------------------------------
// CANDIDATE RETRIEVAL — a METHOD REGISTRY (SPEC-bridgeRevision-091426.md §5; §13 R-BR-7, R-BR-10)
//
// candidateRetrieval.method names a row (candidateRetrievalMethodRegistry.js); the row names every field that method takes, and EVERY field is
// required. Absence is never defaulted: neighbourVote's votes-only form is an explicit null, and a plugin that
// omits `method` is refused rather than read as today's cosine search (R-BR-10 puts the method on every shipped
// plugin for exactly that reason). Each field's value rule is ONE row of the field-rule registry, shared by
// every method that takes the field, so k means the same thing under both. Nothing here tests a method NAME:
// a new method is a row in candidateRetrievalMethodRegistry.js, and this registry follows it.
// ---------------------------------------------------------------------
// ⟪lane C, 2026-10-01⟫ The field lists are READ from the method rows in candidateRetrievalMethodRegistry.js, their one
// home, rather than stated here a second time: a method the orchestrator can run is admitted here the same day, with
// the same fields, and the two can no longer drift apart. The registry requires nothing of this file: no cycle.
const CANDIDATE_RETRIEVAL_METHOD_REGISTRY = Object.freeze(
	candidateRetrievalMethodRegistryLib.CANDIDATE_RETRIEVAL_METHOD_ROW_LIST.reduce((soFar, oneRow) => Object.assign(soFar, { [oneRow.methodName]: Object.freeze({ fieldNameList: oneRow.fieldNameList }) }), {}),
);
const CANDIDATE_RETRIEVAL_METHOD_LIST = Object.freeze(Object.keys(CANDIDATE_RETRIEVAL_METHOD_REGISTRY));
// two rows sharing a method name would collapse into ONE entry above, silently keeping the later row's fields: refused at
// load, by name, before any declaration is judged against a field list nobody wrote
const duplicatedRetrievalMethodName = candidateRetrievalMethodRegistryLib.CANDIDATE_RETRIEVAL_METHOD_ROW_LIST.map((oneRow) => oneRow.methodName).find((oneMethodName, nameIndex, methodNameList) => methodNameList.indexOf(oneMethodName) !== nameIndex);
if (duplicatedRetrievalMethodName !== undefined) {
	throw refuse.byName({ moduleName, what: `candidateRetrievalMethodRegistry's CANDIDATE_RETRIEVAL_METHOD_ROW_LIST names method '${duplicatedRetrievalMethodName}' twice`, where: 'one declared method name, one row; the contract would otherwise read one of the two field lists and drop the other' });
}
const isFiniteCosine = (value) => typeof value === 'number' && Number.isFinite(value) && value >= -1 && value <= 1;
const CANDIDATE_RETRIEVAL_FIELD_RULE_REGISTRY = Object.freeze({
	// the method was resolved to its row before any field rule runs
	method: () => '',
	k: (value) => (Number.isInteger(value) && value >= 1 ? '' : `candidateRetrieval.k ${JSON.stringify(value)} must be a positive integer (the pool ceiling); there is no default`),
	floor: (value) => (isFiniteCosine(value) ? '' : `candidateRetrieval.floor ${JSON.stringify(value)} must be a finite cosine in [-1, 1]; there is no default — choose it against the measured distribution and declare it`),
	embeddingModelVersion: (value) => (isNonEmptyString(value) ? '' : `candidateRetrieval.embeddingModelVersion is required — a vector of another model is refused by name, never compared anyway`),
	hitsPerText: (value) => (Number.isInteger(value) && value >= 1 ? '' : `candidateRetrieval.hitsPerText ${JSON.stringify(value)} must be a positive integer (the hits each text keeps); there is no default`),
	minScore: (value) => (isFiniteCosine(value) ? '' : `candidateRetrieval.minScore ${JSON.stringify(value)} must be a finite cosine in [-1, 1]; there is no default — declare the floor a text hit must reach`),
	// null is the declared votes-only rank; any other value is neighbourVote-v1's object, judged by its owner
	// module. Its reasons name a path inside neighbourVote (some start 'neighbourVote', some 'owner.'), so they
	// are quoted whole after a fixed head rather than spliced onto a path they may not continue.
	neighbourVote: (value) => {
		const scoringReason = value === null ? '' : neighbourVoteLib.neighbourVoteRefusal(value);
		return scoringReason === '' ? '' : `candidateRetrieval.neighbourVote is refused: ${scoringReason}`;
	},
});
const ruleLessFieldName = CANDIDATE_RETRIEVAL_METHOD_LIST.reduce((soFar, oneMethod) => soFar.concat(CANDIDATE_RETRIEVAL_METHOD_REGISTRY[oneMethod].fieldNameList), []).find((oneFieldName) => !Object.prototype.hasOwnProperty.call(CANDIDATE_RETRIEVAL_FIELD_RULE_REGISTRY, oneFieldName));
if (ruleLessFieldName !== undefined) {
	throw refuse.byName({ moduleName, what: `CANDIDATE_RETRIEVAL_METHOD_REGISTRY names field '${ruleLessFieldName}', which has no row in CANDIDATE_RETRIEVAL_FIELD_RULE_REGISTRY`, where: 'every field a method takes needs its value rule; add the row' });
}

// candidateRetrievalReason — '' or the first thing wrong, in a fixed order: the method, then fields that belong
// to ANOTHER method (named as such, so `neighbourVote` under cosineTopK-v1 says whose field it is), then unknown
// fields, then absent fields, then each field's value rule in the row's order.
const candidateRetrievalReason = (retrievalDeclaration) => {
	if (!isPlainObject(retrievalDeclaration)) {
		return `must be an object whose method is one of: ${listAsText(CANDIDATE_RETRIEVAL_METHOD_LIST)} (got ${JSON.stringify(retrievalDeclaration)})`;
	}
	if (retrievalDeclaration.method === undefined) {
		return `candidateRetrieval declares no method; there is no default — declare one of: ${listAsText(CANDIDATE_RETRIEVAL_METHOD_LIST)}`;
	}
	if (!Object.prototype.hasOwnProperty.call(CANDIDATE_RETRIEVAL_METHOD_REGISTRY, retrievalDeclaration.method)) {
		return `candidateRetrieval.method ${JSON.stringify(retrievalDeclaration.method)} is not one of: ${listAsText(CANDIDATE_RETRIEVAL_METHOD_LIST)}`;
	}
	const methodName = retrievalDeclaration.method;
	const methodFieldNameList = CANDIDATE_RETRIEVAL_METHOD_REGISTRY[methodName].fieldNameList;
	const outsideFieldNameList = Object.keys(retrievalDeclaration).filter((oneFieldName) => methodFieldNameList.indexOf(oneFieldName) === -1);
	const foreignFieldName = outsideFieldNameList.find((oneFieldName) => Object.prototype.hasOwnProperty.call(CANDIDATE_RETRIEVAL_FIELD_RULE_REGISTRY, oneFieldName));
	if (foreignFieldName !== undefined) {
		const owningMethodList = CANDIDATE_RETRIEVAL_METHOD_LIST.filter((oneMethod) => CANDIDATE_RETRIEVAL_METHOD_REGISTRY[oneMethod].fieldNameList.indexOf(foreignFieldName) !== -1);
		return `candidateRetrieval carries '${foreignFieldName}', a field of method ${listAsText(owningMethodList)} that method '${methodName}' does not take`;
	}
	if (outsideFieldNameList.length > 0) {
		return `candidateRetrieval carries unknown key '${outsideFieldNameList[0]}'`;
	}
	const absentFieldName = methodFieldNameList.find((oneFieldName) => retrievalDeclaration[oneFieldName] === undefined);
	if (absentFieldName !== undefined) {
		return `candidateRetrieval method '${methodName}' requires '${absentFieldName}' and it is absent; there is no default (declare null where the method admits one)`;
	}
	const fieldReason = methodFieldNameList.map((oneFieldName) => CANDIDATE_RETRIEVAL_FIELD_RULE_REGISTRY[oneFieldName](retrievalDeclaration[oneFieldName])).find((oneReason) => oneReason !== '');
	return fieldReason === undefined ? '' : fieldReason;
};

// ONE registry of kind checkers: (value, { propertyName, contractEntry, bridgeDeclaration }) → '' or a reason
const KIND_CHECKER_REGISTRY = Object.freeze({
	nonEmptyString: (value) => (isNonEmptyString(value) ? '' : `must be a non-empty string (got ${JSON.stringify(value)})`),
	stringOrNull: (value) => (value === null || isNonEmptyString(value) ? '' : `must be a non-empty string or null (got ${JSON.stringify(value)})`),
	lowercaseString: (value) =>
		isNonEmptyString(value) && value === value.toLowerCase() ? '' : `must be a non-empty lowercase string (got ${JSON.stringify(value)})`,
	judgeWording: (value) =>
		isPlainObject(value) && Object.keys(value).join(',') === 'toolCandidateNoun' && isNonEmptyString(value.toolCandidateNoun) && value.toolCandidateNoun.trim() !== ''
			? ''
			: `must be exactly { toolCandidateNoun: <non-empty string> } (got ${JSON.stringify(value)})`,
	lowerCamelString: (value) =>
		isNonEmptyString(value) && /^[a-z][A-Za-z0-9]*$/.test(value) ? '' : `must be a lowerCamel identifier (got ${JSON.stringify(value)})`,
	// subjectDiscriminator — validated against the vocabulary's ONE authored pattern, never a local copy, so
	// a value this contract admits is exactly a value relationshipSubject will compose with. Refuses by name
	// on a non-string and on a pattern miss, quoting both the value and the pattern.
	subjectDiscriminator: (value) =>
		typeof value === 'string' && vocabularyLib.RELATIONSHIP_DISCRIMINATOR_PATTERN.test(value)
			? ''
			: `must match ${vocabularyLib.RELATIONSHIP_DISCRIMINATOR_PATTERN} — lower-case-initial alphanumeric, 32 characters maximum, never carrying the '${vocabularyLib.RELATIONSHIP_DISCRIMINATOR_SEPARATOR}' separator itself (got ${JSON.stringify(value)})`,
	stringList: (value) => (isStringList(value) ? '' : `must be a list of strings (got ${JSON.stringify(value)}); [] means "none", absence is refused`),
	promptIdentifierScan: (value) => promptIdentifierScanLib.declarationReason(value),
	renderedProseIdentifierRule: (value) => renderedProseIdentifierRuleLib.ruleReason(value),
	judgmentPartition: (value) => judgmentPartitionLib.declarationReason(value),
	materialisationFanout: (value) => materialisationFanoutLib.declarationReason(value),
	closedValue: (value, { contractEntry, propertyName }) => closedValueReason(value, contractEntry.allowedValueList, propertyName),
	mappingProvider: (value) => {
		if (!isPlainObject(value)) {
			return `must be { url, verifiedBy } (got ${JSON.stringify(value)})`;
		}
		if (!isUrl(value.url)) {
			return `url ${JSON.stringify(value.url)} is not a URL (http(s)://…)`;
		}
		if (value.verifiedBy !== null && !(isPlainObject(value.verifiedBy) && isNonEmptyString(value.verifiedBy.sessionName) && isNonEmptyString(value.verifiedBy.date) && isNonEmptyString(value.verifiedBy.note))) {
			return `verifiedBy must be null (not yet verified — export refuses) or { sessionName, date, note } (got ${JSON.stringify(value.verifiedBy)})`;
		}
		const extra = Object.keys(value).filter((oneName) => oneName !== 'url' && oneName !== 'verifiedBy');
		return extra.length ? `carries unknown key '${extra[0]}'; the shape is exactly { url, verifiedBy }` : '';
	},
	curiePrefix: (value) => {
		if (!isPlainObject(value) || !isNonEmptyString(value.prefix) || !isNonEmptyString(value.iri)) {
			return `must be { prefix, iri } (got ${JSON.stringify(value)})`;
		}
		return /^[A-Za-z][A-Za-z0-9]*$/.test(value.prefix) ? '' : `prefix '${value.prefix}' is not CURIE-safe (letters and digits only)`;
	},
	sourceChannelList: (value, { bridgeDeclaration }) => {
		if (!Array.isArray(value)) {
			return `must be a list of channel objects (got ${JSON.stringify(value)})`;
		}
		// EMPTINESS IS ROW-CONDITIONAL (RULING §11.9, approved 2026-08-17): a basis whose acquisition row names a
		// walkChannelSourceKind must declare at least one channel; a basis whose row names null walks NOTHING and
		// must declare EXACTLY zero. Both directions refuse by name — an empty list is never silently tolerated.
		const acquisitionRow = SOURCE_ACQUISITION_REGISTRY[bridgeDeclaration.matchBasis];
		if (acquisitionRow !== undefined && acquisitionRow.walkChannelSourceKind === null) {
			return value.length === 0 ? '' : `matchBasis '${bridgeDeclaration.matchBasis}' walks NOTHING (its acquisition row names no walkChannelSourceKind) and must declare an EMPTY sourceChannelList; it declares ${value.length} channel(s) (${value.map((oneChannel) => (isPlainObject(oneChannel) ? oneChannel.channelKey : '?')).join(', ')})`;
		}
		if (value.length === 0) {
			return `must be a NON-EMPTY list of channel objects for matchBasis '${bridgeDeclaration.matchBasis}' (its acquisition row names walkChannelSourceKind '${acquisitionRow === undefined ? '?' : acquisitionRow.walkChannelSourceKind}')`;
		}
		const seenChannelKeys = {};
		for (let channelIndex = 0; channelIndex < value.length; channelIndex++) {
			const oneChannel = value[channelIndex];
			if (!isPlainObject(oneChannel) || !isNonEmptyString(oneChannel.channelKey)) {
				return `entry ${channelIndex} must be a channel object carrying channelKey`;
			}
			const channelKey = oneChannel.channelKey;
			if (seenChannelKeys[channelKey]) {
				return `channelKey '${channelKey}' is declared twice`;
			}
			seenChannelKeys[channelKey] = true;
			const kindReason = closedValueReason(oneChannel.sourceKind, SOURCE_KIND_LIST, `channel '${channelKey}' sourceKind`);
			if (kindReason) {
				return kindReason;
			}
			const tierReason = closedValueReason(oneChannel.tier, CHANNEL_TIER_LIST, `channel '${channelKey}' tier`);
			if (tierReason) {
				return tierReason;
			}
			const dispositionReason = closedValueReason(oneChannel.disposition, CHANNEL_DISPOSITION_LIST, `channel '${channelKey}' disposition`);
			if (dispositionReason) {
				return dispositionReason;
			}
			if (oneChannel.tier === 'value' && oneChannel.disposition !== 'refuseByNameAndCount') {
				return `channel '${channelKey}' is tier 'value' and MUST carry disposition 'refuseByNameAndCount' in v1 (BR-080, BR-134); got '${oneChannel.disposition}'`;
			}
			if (!isStringList(oneChannel.absentTargetSentinelList)) {
				return `channel '${channelKey}' absentTargetSentinelList must be a list of strings ([] to say "no sentinel")`;
			}
			if (oneChannel.sourceKind === 'document') {
				if (!isNonEmptyString(oneChannel.relativePathFromBundleRoot) || path.isAbsolute(oneChannel.relativePathFromBundleRoot)) {
					return `document channel '${channelKey}' needs a RELATIVE relativePathFromBundleRoot`;
				}
				if (!isNonEmptyString(oneChannel.checksumListRelativePathFromBundleRoot) || path.isAbsolute(oneChannel.checksumListRelativePathFromBundleRoot)) {
					return `document channel '${channelKey}' needs a RELATIVE checksumListRelativePathFromBundleRoot (the SHA256SUMS)`;
				}
				if (!isNonEmptyString(oneChannel.encoding)) {
					return `document channel '${channelKey}' must declare encoding (utf-8, latin1, …); no default`;
				}
				if (oneChannel.headerOverrideByIndex !== undefined) {
					if (!isPlainObject(oneChannel.headerOverrideByIndex) || Object.keys(oneChannel.headerOverrideByIndex).some((oneIndex) => !/^\d+$/.test(oneIndex) || !isNonEmptyString(oneChannel.headerOverrideByIndex[oneIndex]))) {
						return `document channel '${channelKey}' headerOverrideByIndex must map a column INDEX to a name`;
					}
				}
				if (oneChannel.channelPropertyList !== undefined) {
					return `document channel '${channelKey}' must not declare channelPropertyList (that is a forgedGraph channel's key)`;
				}
			} else {
				if (!isStringList(oneChannel.channelPropertyList) || oneChannel.channelPropertyList.length === 0) {
					return `forgedGraph channel '${channelKey}' MUST declare a non-empty channelPropertyList — the node properties the walk may read UNBLINDED and nothing else (RULING BF7)`;
				}
				if (oneChannel.relativePathFromBundleRoot !== undefined || oneChannel.checksumListRelativePathFromBundleRoot !== undefined || oneChannel.encoding !== undefined || oneChannel.headerOverrideByIndex !== undefined) {
					return `forgedGraph channel '${channelKey}' must not declare a document key (relativePathFromBundleRoot / checksumList… / encoding / headerOverrideByIndex)`;
				}
			}
			if (oneChannel.disposition === 'walk') {
				const classificationReason = columnClassificationReason(oneChannel.columnClassification, channelKey);
				if (classificationReason) {
					return classificationReason;
				}
				if (oneChannel.headerColumnList !== undefined) {
					return `walk channel '${channelKey}' must not declare headerColumnList (that is a refuseByNameAndCount channel's key; coverage comes from the header itself)`;
				}
			} else {
				if (!isStringList(oneChannel.headerColumnList)) {
					return `refuseByNameAndCount channel '${channelKey}' MUST list its header (headerColumnList) so the count is honest (RULING BF6)`;
				}
				if (oneChannel.columnClassification !== undefined) {
					return `refuseByNameAndCount channel '${channelKey}' is EXEMPT from coverage and must not carry columnClassification`;
				}
			}
			const knownChannelKeyList = ['channelKey', 'sourceKind', 'relativePathFromBundleRoot', 'checksumListRelativePathFromBundleRoot', 'encoding', 'headerOverrideByIndex', 'channelPropertyList', 'tier', 'disposition', 'absentTargetSentinelList', 'columnClassification', 'headerColumnList'];
			const unknownChannelKey = Object.keys(oneChannel).find((oneName) => knownChannelKeyList.indexOf(oneName) === -1);
			if (unknownChannelKey !== undefined) {
				return `channel '${channelKey}' carries unknown key '${unknownChannelKey}'`;
			}
		}
		const requiredWalkKind = acquisitionRow === undefined ? undefined : acquisitionRow.walkChannelSourceKind;
		if (requiredWalkKind !== undefined && requiredWalkKind !== null && !value.some((oneChannel) => oneChannel.sourceKind === requiredWalkKind && oneChannel.disposition === 'walk')) {
			return `matchBasis '${bridgeDeclaration.matchBasis}' needs at least one '${requiredWalkKind}' walk channel`;
		}
		return '';
	},
	subjectIdentity: (value, { bridgeDeclaration }) => {
		if (!isPlainObject(value)) {
			return `must be { kind: 'columnTuple', columnList } | { kind: 'forgedNode', property } (got ${JSON.stringify(value)})`;
		}
		const kindReason = closedValueReason(value.kind, SUBJECT_IDENTITY_KIND_LIST, 'subjectIdentity.kind');
		if (kindReason) {
			return kindReason;
		}
		return SUBJECT_IDENTITY_KIND_VALIDATOR_REGISTRY[value.kind](value, { bridgeDeclaration });
	},
	curiePrefixList: (value) => (Array.isArray(value) && value.length > 0 && value.every((onePrefix) => typeof onePrefix === 'string' && /^[A-Za-z][A-Za-z0-9]*$/.test(onePrefix)) && new Set(value).size === value.length ? '' : `must be a non-empty list of distinct CURIE-safe prefixes (letters and digits) (got ${JSON.stringify(value)})`),
	// ⟪ctdlHub P6⟫ the rule kinds live with their resolvers (declaredTargetResolution.js), so the checker and the resolver can never disagree
	declaredTargetRuleList: (value) => declaredTargetResolutionLib.declaredTargetRuleListRefusal(value),
	tupleFieldColumnMap: (value, { bridgeDeclaration }) => {
		if (!isPlainObject(value)) {
			return `must be an object tupleField → { column, transform } (got ${JSON.stringify(value)})`;
		}
		// ⟪ctdlHub P6⟫ the join field is the acquisition row's targetKeyTupleField (canonicalKey for the hub-card documentary
		// bases, termIri for declared identity); the map must name it, and termIri belongs to declared identity alone
		const joinRow = SOURCE_ACQUISITION_REGISTRY[bridgeDeclaration.matchBasis];
		if (joinRow === undefined || typeof joinRow.targetKeyTupleField !== 'string') {
			return `matchBasis '${bridgeDeclaration.matchBasis}' names no join field (SOURCE_ACQUISITION_REGISTRY targetKeyTupleField), so no tupleFieldColumnMap can be checked`;
		}
		const joinFieldName = joinRow.targetKeyTupleField;
		if (value[joinFieldName] === undefined) {
			return `MUST name ${joinFieldName} (the join key of matchBasis '${bridgeDeclaration.matchBasis}'); nothing is inferred`;
		}
		const strayJoinField = Array.from(new Set(Object.keys(SOURCE_ACQUISITION_REGISTRY).map((oneBasis) => SOURCE_ACQUISITION_REGISTRY[oneBasis].targetKeyTupleField).filter((oneField) => oneField !== null))).find((oneField) => oneField !== joinFieldName && value[oneField] !== undefined);
		if (strayJoinField !== undefined) {
			return `names '${strayJoinField}', the join key of another basis; matchBasis '${bridgeDeclaration.matchBasis}' joins on ${joinFieldName}`;
		}
		const fieldList = Object.keys(value);
		const walkChannelList = walkChannelListOf(bridgeDeclaration);
		for (let fieldIndex = 0; fieldIndex < fieldList.length; fieldIndex++) {
			const oneField = fieldList[fieldIndex];
			if (RETIRED_TUPLE_FIELD_REASON_BY_NAME[oneField] !== undefined) {
				return RETIRED_TUPLE_FIELD_REASON_BY_NAME[oneField];
			}
			if (DECLARABLE_TUPLE_FIELD_LIST.indexOf(oneField) === -1) {
				return `'${oneField}' is not a tuple field (${listAsText(DECLARABLE_TUPLE_FIELD_LIST)})`;
			}
			const oneEntry = value[oneField];
			if (!isPlainObject(oneEntry) || !isNonEmptyString(oneEntry.column) || !isNonEmptyString(oneEntry.transform)) {
				return `${oneField} must be { column, transform }`;
			}
			if (transformRegistryLib.TRANSFORM_NAME_LIST.indexOf(oneEntry.transform) === -1) {
				return `${oneField}.transform '${oneEntry.transform}' is not in TRANSFORM_REGISTRY (${listAsText(transformRegistryLib.TRANSFORM_NAME_LIST)})`;
			}
			if (!walkChannelList.some((oneChannel) => oneChannel.columnClassification.tupleFieldColumnList.indexOf(oneEntry.column) !== -1)) {
				return `${oneField}.column '${oneEntry.column}' is not classified in any walk channel's tupleFieldColumnList`;
			}
		}
		return '';
	},
	predicateSource: (value, { bridgeDeclaration }) => {
		if (!isPlainObject(value)) {
			return `must be one of the closed kinds { kind: column | labelTable | channelAssertion, … } (got ${JSON.stringify(value)}); 'none' is not a kind — declare what the source asserts or do not register the channel`;
		}
		const kindReason = closedValueReason(value.kind, PREDICATE_SOURCE_KIND_LIST, 'predicateSource.kind');
		if (kindReason) {
			return kindReason;
		}
		const walkChannelList = walkChannelListOf(bridgeDeclaration);
		return PREDICATE_SOURCE_KIND_VALIDATOR_REGISTRY[value.kind](value, { walkChannelList });
	},
	evidenceColumnMap: (value, { bridgeDeclaration }) => {
		if (!isPlainObject(value) || !isStringList(value.subject) || !isStringList(value.assertion)) {
			return `must be { subject: [columns], assertion: [columns] } (either may be [])`;
		}
		const extra = Object.keys(value).filter((oneName) => oneName !== 'subject' && oneName !== 'assertion');
		if (extra.length) {
			return `carries unknown key '${extra[0]}'`;
		}
		const walkChannelList = walkChannelListOf(bridgeDeclaration);
		const isReferenceable = (oneColumn) => walkChannelList.some((oneChannel) => EVIDENCE_REFERENCE_LIST_NAME_LIST.some((oneListName) => oneChannel.columnClassification[oneListName].indexOf(oneColumn) !== -1));
		// a forgedGraph walk channel's evidence columns are the source NODE's own properties read through
		// forEvidence(); they are referenceable when the channel classifies them OR when the channel is a
		// forgedGraph channel (its record's remaining properties come from the node itself, SPEC §11)
		const hasForgedGraphWalk = walkChannelList.some((oneChannel) => oneChannel.sourceKind === 'forgedGraph');
		const outside = value.subject.concat(value.assertion).find((oneColumn) => !isReferenceable(oneColumn) && !hasForgedGraphWalk);
		return outside !== undefined ? `names '${outside}', which no walk channel classifies as evidenceOnly / carriedRecord / sourceLabel` : '';
	},
	consistencyCheckColumnList: (value, { bridgeDeclaration }) => {
		if (!Array.isArray(value)) {
			return `must be a list (may be []) of { column, transform, against, disposition }`;
		}
		const walkChannelList = walkChannelListOf(bridgeDeclaration);
		for (let entryIndex = 0; entryIndex < value.length; entryIndex++) {
			const oneEntry = value[entryIndex];
			if (!isPlainObject(oneEntry) || !isNonEmptyString(oneEntry.column) || !isNonEmptyString(oneEntry.transform) || !isNonEmptyString(oneEntry.against)) {
				return `entry ${entryIndex} must be { column, transform, against, disposition }`;
			}
			if (transformRegistryLib.TRANSFORM_NAME_LIST.indexOf(oneEntry.transform) === -1) {
				return `entry '${oneEntry.column}' transform '${oneEntry.transform}' is not in TRANSFORM_REGISTRY`;
			}
			if (oneEntry.against !== 'canonicalKey' && !/^card\.[A-Za-z]+$/.test(oneEntry.against)) {
				return `entry '${oneEntry.column}' against must be 'canonicalKey' or 'card.<property>' (got '${oneEntry.against}')`;
			}
			const dispositionReason = closedValueReason(oneEntry.disposition, CONSISTENCY_DISPOSITION_LIST, `entry '${oneEntry.column}' disposition`);
			if (dispositionReason) {
				return dispositionReason;
			}
			if (!walkChannelList.some((oneChannel) => oneChannel.columnClassification.consistencyCheckColumnList.indexOf(oneEntry.column) !== -1)) {
				return `entry column '${oneEntry.column}' is not classified in any walk channel's consistencyCheckColumnList`;
			}
		}
		return '';
	},
	segmentNormalisationRuleList: (value) => {
		if (!Array.isArray(value)) {
			return `must be a list (may be []) of { appliesTo, match, action }`;
		}
		for (let entryIndex = 0; entryIndex < value.length; entryIndex++) {
			const oneEntry = value[entryIndex];
			if (!isPlainObject(oneEntry) || !isNonEmptyString(oneEntry.match)) {
				return `entry ${entryIndex} must be { appliesTo, match (non-empty), action }`;
			}
			const appliesReason = closedValueReason(oneEntry.appliesTo, SEGMENT_RULE_APPLIES_TO_LIST, `entry ${entryIndex} appliesTo`);
			if (appliesReason) {
				return appliesReason;
			}
			const actionReason = closedValueReason(oneEntry.action, SEGMENT_RULE_ACTION_LIST, `entry ${entryIndex} action`);
			if (actionReason) {
				return actionReason;
			}
		}
		return '';
	},
	classSideRemodelTable: (value) => {
		if (!Array.isArray(value)) {
			return `must be a list (may be []) of { canonicalKey, sourceDomainId, sourceSubjectQualifier?, targetDomainId }`;
		}
		for (let entryIndex = 0; entryIndex < value.length; entryIndex++) {
			const oneEntry = value[entryIndex];
			if (!isPlainObject(oneEntry) || !isNonEmptyString(oneEntry.canonicalKey) || !isNonEmptyString(oneEntry.sourceDomainId) || !isNonEmptyString(oneEntry.targetDomainId)) {
				return `entry ${entryIndex} must carry canonicalKey, sourceDomainId, targetDomainId`;
			}
		}
		return '';
	},
	evidenceHooksDeclared: (value) => {
		if (!isPlainObject(value)) {
			return `must be { nominate, walkEvidence, globalGuidance } booleans`;
		}
		const missing = EVIDENCE_HOOK_NAME_LIST.find((oneName) => typeof value[oneName] !== 'boolean');
		if (missing !== undefined) {
			return `${missing} must be a boolean (absent is absent, never defaulted)`;
		}
		const extra = Object.keys(value).find((oneName) => EVIDENCE_HOOK_NAME_LIST.indexOf(oneName) === -1);
		return extra !== undefined ? `carries unknown hook name '${extra}'` : '';
	},
	compatibilityDeclarationList: (value) => {
		if (!Array.isArray(value)) {
			return `must be a list (got ${JSON.stringify(value)})`;
		}
		return bridgeAllowanceRegistryLib.allowanceListReason(value);
	},
	// subjectSource — the NON-walk entry into subject grouping (RULING §11.11): subjects are the graph's own
	// nodes carrying `label`, narrowed to the stableId list at `scopeStableIdListPath` (evaluation scope as
	// DATA, an absolute path read as JSON). `label` is DATA — the framework names no standard.
	subjectSource: (value) => {
		if (!isPlainObject(value)) {
			return `must be { kind, label, scopeStableIdListPath } (got ${JSON.stringify(value)})`;
		}
		const kindReason = closedValueReason(value.kind, SUBJECT_SOURCE_KIND_LIST, 'subjectSource.kind');
		if (kindReason) {
			return kindReason;
		}
		if (!isNonEmptyString(value.label) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value.label)) {
			return `subjectSource.label ${JSON.stringify(value.label)} is not a graph label`;
		}
		if (value.scopeStableIdListPath !== null && !isNonEmptyString(value.scopeStableIdListPath)) {
			return `subjectSource.scopeStableIdListPath must be a path to a JSON list of stableIds, or null to mean "every node carrying the label" — absent is refused`;
		}
		const extra = Object.keys(value).filter((oneName) => ['kind', 'label', 'scopeStableIdListPath'].indexOf(oneName) === -1);
		return extra.length ? `subjectSource carries unknown key '${extra[0]}'` : '';
	},
	// candidateRetrieval — the method and its fields, through CANDIDATE_RETRIEVAL_METHOD_REGISTRY. Every declared
	// value is a member of the census-fixture key (RULING §11.3/§11.10) and rides in the block header (R-BR-7):
	// changing one re-keys the fixture rather than silently invalidating it. The framework READS vectors and
	// never makes them (BG-CONTAIN stands).
	candidateRetrieval: (value) => candidateRetrievalReason(value),
	// renderingAllowList — the POSITIVE blinding mechanism (RULING §11.4). The rendered subject block and the
	// rendered candidate block carry ONLY these property names. Two refusals here, both at DECLARATION time:
	// an empty side (a rendering of nothing is not a judgement), and any name on RENDERING_NEVER_NAME_LIST or blinded —
	// so a plugin cannot allow-list an identifier even by accident. The renderer enforces the list itself; this
	// is the earlier of the two nets.
	renderingAllowList: (value, { bridgeDeclaration }) => {
		const neverRenderedNameList = neverRenderedNameListFor(bridgeDeclaration.blindingDeclaration);
		if (!isPlainObject(value) || !isStringList(value.subject) || !isStringList(value.candidate)) {
			return `must be { subject: [propertyNames], candidate: [propertyNames] } (got ${JSON.stringify(value)})`;
		}
		const extra = Object.keys(value).filter((oneName) => oneName !== 'subject' && oneName !== 'candidate');
		if (extra.length) {
			return `renderingAllowList carries unknown key '${extra[0]}'; the shape is exactly { subject, candidate }`;
		}
		const emptySide = ['subject', 'candidate'].find((oneSide) => value[oneSide].length === 0);
		if (emptySide !== undefined) {
			return `renderingAllowList.${emptySide} is EMPTY — a side that renders nothing cannot be judged`;
		}
		for (let sideIndex = 0; sideIndex < 2; sideIndex++) {
			const oneSide = ['subject', 'candidate'][sideIndex];
			const forbidden = value[oneSide].find((oneName) => neverRenderedNameList.indexOf(oneName) !== -1);
			if (forbidden !== undefined) {
				return `renderingAllowList.${oneSide} names '${forbidden}', which is on RENDERING_NEVER_NAME_LIST or the bridge's blindingDeclaration (${listAsText(neverRenderedNameList)}) — an identifier is never rendered to the judge (§4 the bias audit)`;
			}
			const duplicate = value[oneSide].find((oneName, oneIndex) => value[oneSide].indexOf(oneName) !== oneIndex);
			if (duplicate !== undefined) {
				return `renderingAllowList.${oneSide} names '${duplicate}' twice`;
			}
		}
		return '';
	},
	judgePromptVariant: (value, { propertyName }) => closedValueReason(value, JUDGE_PROMPT_VARIANT_LIST, propertyName),
	owningConstructDefinitionSource: (value) => owningConstructDefinitionLib.owningConstructDefinitionSourceReason(value),
	choiceQuestionFormName: (value, { propertyName }) => closedValueReason(value, CHOICE_QUESTION_FORM_NAME_LIST, propertyName),
	// predicateByCategory — the v1 category→predicate table (RULING §11.7 (a)). EVERY judge category must be
	// named and nothing else: a category the table forgets would otherwise reach the edge builder with no
	// relation and be defaulted, which is the failure this whole contract exists to prevent.
	predicateByCategory: (value) => {
		if (!isPlainObject(value)) {
			return `must be an object judgeCategory → SKOS predicate covering exactly ${listAsText(JUDGE_CATEGORY_LIST)} (got ${JSON.stringify(value)})`;
		}
		const missing = JUDGE_CATEGORY_LIST.find((oneCategory) => value[oneCategory] === undefined);
		if (missing !== undefined) {
			return `predicateByCategory names no predicate for judge category '${missing}' (the judge can return it; an unnamed category would be defaulted at the edge)`;
		}
		const extra = Object.keys(value).find((oneName) => JUDGE_CATEGORY_LIST.indexOf(oneName) === -1);
		if (extra !== undefined) {
			return `predicateByCategory names '${extra}', which is not a judge category (${listAsText(JUDGE_CATEGORY_LIST)})`;
		}
		const notSkos = JUDGE_CATEGORY_LIST.find((oneCategory) => SKOS_PREDICATES.indexOf(value[oneCategory]) === -1);
		return notSkos !== undefined ? `predicateByCategory['${notSkos}'] = ${JSON.stringify(value[notSkos])} is not a SKOS_PREDICATES member (${listAsText(SKOS_PREDICATES)})` : '';
	},
	// mappingTool — what PRODUCED a derived mapping, in place of the mapping PROVIDER a documentary basis names
	// (Profile §4.3 as amended, RULING §11.7 (c)): SSSOM mapping_provider absent, mapping_tool + version on
	// every row.
	mappingTool: (value) => {
		if (!isPlainObject(value) || !isNonEmptyString(value.name) || !isNonEmptyString(value.version)) {
			return `must be { name, version } — the tool that produced the mapping, on every SSSOM row (got ${JSON.stringify(value)})`;
		}
		const extra = Object.keys(value).filter((oneName) => oneName !== 'name' && oneName !== 'version');
		return extra.length ? `mappingTool carries unknown key '${extra[0]}'; the shape is exactly { name, version }` : '';
	},
});

// ---------------------------------------------------------------------
// registration-time file resolution + header coverage (RULING BF6) — the ONE I/O in this module
// ---------------------------------------------------------------------

// a minimal RFC-4180 header-line reader: quotes, doubled quotes, commas — the framework parses ONLY the
// header row, for coverage; the plugin parses its own rows (SPEC §15.17)
const parseCsvHeaderLine = (headerLine) => {
	const cellList = [];
	let cell = '';
	let inQuotes = false;
	for (let charIndex = 0; charIndex < headerLine.length; charIndex++) {
		const oneChar = headerLine[charIndex];
		if (inQuotes) {
			if (oneChar === '"' && headerLine[charIndex + 1] === '"') {
				cell += '"';
				charIndex++;
			} else if (oneChar === '"') {
				inQuotes = false;
			} else {
				cell += oneChar;
			}
		} else if (oneChar === '"') {
			inQuotes = true;
		} else if (oneChar === ',') {
			cellList.push(cell);
			cell = '';
		} else {
			cell += oneChar;
		}
	}
	cellList.push(cell);
	return cellList;
};

const decodeBytes = ({ bytes, encoding, channelKey }) => {
	const decoder = new TextDecoder(encoding, { fatal: true });
	let text = '';
	let decodeFault = '';
	const attempt = () => {
		text = decoder.decode(bytes);
	};
	try {
		attempt();
	} catch (decodeError) {
		decodeFault = decodeError.message;
	}
	if (decodeFault) {
		return { error: `channel '${channelKey}' bytes do not decode as declared encoding '${encoding}' (${decodeFault})` };
	}
	return { text: text.charCodeAt(0) === 0xfeff ? text.slice(1) : text };
};

// documentChannelHeaderFor — resolve the file against bundleDirPath, read the header row, apply the
// index override, refuse a surviving duplicate → { headerColumnList } | { error }
const documentChannelHeaderFor = ({ oneChannel, bundleDirPath }) => {
	const filePath = path.join(bundleDirPath, oneChannel.relativePathFromBundleRoot);
	const checksumFilePath = path.join(bundleDirPath, oneChannel.checksumListRelativePathFromBundleRoot);
	if (!fs.existsSync(filePath)) {
		return { error: `document channel '${oneChannel.channelKey}' file is absent on disk: ${filePath}` };
	}
	if (!fs.existsSync(checksumFilePath)) {
		return { error: `document channel '${oneChannel.channelKey}' checksum list is absent on disk: ${checksumFilePath}` };
	}
	const bytes = fs.readFileSync(filePath);
	const decoded = decodeBytes({ bytes, encoding: oneChannel.encoding, channelKey: oneChannel.channelKey });
	if (decoded.error) {
		return { error: decoded.error };
	}
	const firstLine = decoded.text.split(/\r?\n/)[0];
	const rawHeaderList = parseCsvHeaderLine(firstLine).map((oneName) => oneName.trim());
	// headerOverrideByIndex is an OPTIONAL channel key (validated above when present): absent means no override
	const override = oneChannel.headerOverrideByIndex === undefined ? {} : oneChannel.headerOverrideByIndex;
	const headerColumnList = rawHeaderList.map((oneName, oneIndex) => (override[String(oneIndex)] !== undefined ? override[String(oneIndex)] : oneName));
	const badOverrideIndex = Object.keys(override).find((oneIndex) => Number(oneIndex) >= rawHeaderList.length);
	if (badOverrideIndex !== undefined) {
		return { error: `document channel '${oneChannel.channelKey}' headerOverrideByIndex names index ${badOverrideIndex} but the header has ${rawHeaderList.length} columns` };
	}
	const seen = {};
	for (let columnIndex = 0; columnIndex < headerColumnList.length; columnIndex++) {
		const oneName = headerColumnList[columnIndex];
		if (seen[oneName] !== undefined) {
			return { error: `document channel '${oneChannel.channelKey}' header name '${oneName}' is DUPLICATED at indexes ${seen[oneName]} and ${columnIndex} and no headerOverrideByIndex resolves it` };
		}
		seen[oneName] = columnIndex;
	}
	return { headerColumnList, filePath, checksumFilePath };
};

// coverageReason — every header column in EXACTLY ONE classification list; every classified column in the
// header (walk channels only; refuseByNameAndCount channels are exempt but must LIST their header)
const coverageReason = ({ oneChannel, headerColumnList }) => {
	const classifiedSet = classifiedColumnSetFor(oneChannel.columnClassification);
	const unclassified = headerColumnList.find((oneName) => !classifiedSet.has(oneName));
	if (unclassified !== undefined) {
		return `channel '${oneChannel.channelKey}' header column '${unclassified}' is UNCLASSIFIED — put it in exactly one of ${listAsText(COLUMN_CLASSIFICATION_LIST_NAME_LIST)} (ignoredColumnList names it so silence is not mistaken for coverage)`;
	}
	const absent = Array.from(classifiedSet).find((oneName) => headerColumnList.indexOf(oneName) === -1);
	if (absent !== undefined) {
		return `channel '${oneChannel.channelKey}' classifies column '${absent}', which is ABSENT from the header (${listAsText(headerColumnList)})`;
	}
	return '';
};

// resolveChannels — for every channel: document → header + paths; forgedGraph → channelPropertyList as
// header; walk → coverage; → { channelResolutionByKey } | { error }
const resolveChannels = ({ bridgeDeclaration, bundleDirPath }) => {
	const channelResolutionByKey = {};
	for (let channelIndex = 0; channelIndex < bridgeDeclaration.sourceChannelList.length; channelIndex++) {
		const oneChannel = bridgeDeclaration.sourceChannelList[channelIndex];
		let headerColumnList;
		let filePath = null;
		let checksumFilePath = null;
		if (oneChannel.sourceKind === 'document') {
			const resolved = documentChannelHeaderFor({ oneChannel, bundleDirPath });
			if (resolved.error) {
				return { error: resolved.error };
			}
			headerColumnList = resolved.headerColumnList;
			filePath = resolved.filePath;
			checksumFilePath = resolved.checksumFilePath;
		} else {
			headerColumnList = oneChannel.channelPropertyList.slice();
		}
		if (oneChannel.disposition === 'walk') {
			const reason = coverageReason({ oneChannel, headerColumnList });
			if (reason) {
				return { error: reason };
			}
		} else {
			// a refuseByNameAndCount channel (value tier included) DECLARES its header; the declaration is VERIFIED against
			// the file — count AND names, in order — exactly as a walk channel's classification is (RULING BR5): a declared
			// header that does not match the file is a lie about what is being counted
			const declaredList = oneChannel.headerColumnList;
			if (declaredList.length !== headerColumnList.length) {
				return { error: `channel '${oneChannel.channelKey}' declares headerColumnList of ${declaredList.length} column(s) but the file's header has ${headerColumnList.length} (${listAsText(headerColumnList)}) — declare the header as it is (RULING BR5)` };
			}
			const mismatchIndex = headerColumnList.findIndex((oneName, oneIndex) => declaredList[oneIndex] !== oneName);
			if (mismatchIndex !== -1) {
				return { error: `channel '${oneChannel.channelKey}' declares headerColumnList[${mismatchIndex}] = '${declaredList[mismatchIndex]}' but the file's header has '${headerColumnList[mismatchIndex]}' there — declare the header as it is (RULING BR5)` };
			}
		}
		channelResolutionByKey[oneChannel.channelKey] = Object.freeze({
			channelKey: oneChannel.channelKey,
			sourceKind: oneChannel.sourceKind,
			disposition: oneChannel.disposition,
			tier: oneChannel.tier,
			headerColumnList: Object.freeze(headerColumnList),
			filePath,
			checksumFilePath,
			snapshotDirPath: checksumFilePath === null ? null : path.dirname(checksumFilePath),
			relativePathFromSnapshotDir: filePath === null ? null : path.relative(path.dirname(checksumFilePath), filePath),
		});
	}
	return { channelResolutionByKey: Object.freeze(channelResolutionByKey) };
};

// ---------------------------------------------------------------------
// validateBridgeDeclaration({ bridgeDeclaration, bundleDirPath }) → { error: Error } | { channelResolutionByKey }
// ---------------------------------------------------------------------
const validateBridgeDeclaration = ({ bridgeDeclaration, bundleDirPath } = {}) => {
	const refuseWith = (what, where) => ({ error: refuse.byName({ moduleName, what, where }) });
	if (!isPlainObject(bridgeDeclaration)) {
		return refuseWith(`bridgeDeclaration is ${bridgeDeclaration === null ? 'null' : Array.isArray(bridgeDeclaration) ? 'an array' : `a ${typeof bridgeDeclaration}`}`, 'a plugin file exports { bridgeDeclaration, bridgeHooks }; the declaration is the DATA object of SPEC §4.1');
	}
	if (!isNonEmptyString(bundleDirPath) || !fs.existsSync(bundleDirPath)) {
		return refuseWith(`bundleDirPath ${JSON.stringify(bundleDirPath)} is not a directory on disk`, 'registerPlugin resolves document channels against the plugin bundle');
	}
	const contractNameList = Object.keys(BRIDGE_DECLARATION_CONTRACT);
	// unknown keys first — a typo must not become a silently ignored declaration
	const unknownName = Object.keys(bridgeDeclaration).find((oneName) => contractNameList.indexOf(oneName) === -1);
	if (unknownName !== undefined) {
		return refuseWith(`bridgeDeclaration carries unknown key '${unknownName}'`, `BRIDGE_DECLARATION_CONTRACT names ${listAsText(contractNameList)}; remove or rename it`);
	}
	for (let nameIndex = 0; nameIndex < contractNameList.length; nameIndex++) {
		const propertyName = contractNameList[nameIndex];
		const contractEntry = BRIDGE_DECLARATION_CONTRACT[propertyName];
		const value = bridgeDeclaration[propertyName];
		if (contractEntry.presentIff !== undefined) {
			// a conditionally-present key: its governing key was walked (and validated) EARLIER in contract order
			const governing = bridgeDeclaration[contractEntry.presentIff.key];
			const expectedPresent = isPlainObject(governing) && governing[contractEntry.presentIff.member] === contractEntry.presentIff.value;
			if (expectedPresent && value === undefined) {
				return refuseWith(`bridgeDeclaration is missing key '${propertyName}' (REQUIRED because ${contractEntry.presentIff.key}.${contractEntry.presentIff.member} is ${JSON.stringify(contractEntry.presentIff.value)})`, `declare ${propertyName} (${contractEntry.kind}); absent is absent, never defaulted (RULING BR4)`);
			}
			if (!expectedPresent && value !== undefined) {
				return refuseWith(`bridgeDeclaration carries key '${propertyName}' which is FORBIDDEN while ${contractEntry.presentIff.key}.${contractEntry.presentIff.member} is not ${JSON.stringify(contractEntry.presentIff.value)}`, `remove ${propertyName} (an empty list is not "absent"; the key must not be declared) or change ${contractEntry.presentIff.key}.${contractEntry.presentIff.member} (RULING BR4)`);
			}
			if (!expectedPresent) {
				continue;
			}
		} else if (contractEntry.basisConditional === true) {
			// presence ruled by the acquisition ROW, never by the basis NAME. matchBasis is validated earlier in
			// contract order, so the row is resolvable here; an unknown basis was already refused at its own row.
			const acquisitionRow = SOURCE_ACQUISITION_REGISTRY[bridgeDeclaration.matchBasis];
			if (acquisitionRow === undefined) {
				return refuseWith(`matchBasis '${bridgeDeclaration.matchBasis}' names no SOURCE_ACQUISITION_REGISTRY row`, `every matchBasis declares HOW it acquires subjects and pools; add the row (${listAsText(Object.keys(SOURCE_ACQUISITION_REGISTRY))} are registered)`);
			}
			const requiredByRow = acquisitionRow.requiredDeclarationKeyList.indexOf(propertyName) !== -1;
			const forbiddenByRow = acquisitionRow.forbiddenDeclarationKeyList.indexOf(propertyName) !== -1;
			if (requiredByRow && value === undefined) {
				return refuseWith(`bridgeDeclaration is missing key '${propertyName}', which matchBasis '${bridgeDeclaration.matchBasis}' REQUIRES`, `declare ${propertyName} (${contractEntry.kind}); absent is absent, never defaulted (SOURCE_ACQUISITION_REGISTRY.${bridgeDeclaration.matchBasis}.requiredDeclarationKeyList)`);
			}
			if (forbiddenByRow && value !== undefined) {
				return refuseWith(`bridgeDeclaration carries key '${propertyName}', which matchBasis '${bridgeDeclaration.matchBasis}' FORBIDS`, `remove ${propertyName} (SOURCE_ACQUISITION_REGISTRY.${bridgeDeclaration.matchBasis}.forbiddenDeclarationKeyList); a key that this acquisition cannot honour must not be declared, not even as null`);
			}
			if (!requiredByRow && !forbiddenByRow && value === undefined) {
				return refuseWith(`bridgeDeclaration key '${propertyName}' is neither required nor forbidden by matchBasis '${bridgeDeclaration.matchBasis}' and is absent`, `every basisConditional key is named in exactly ONE of the acquisition row's two lists; this one is in neither, which is a registry hole, not a permission`);
			}
			if (value === undefined) {
				continue;
			}
		} else if (contractEntry.optional === true && value === undefined) {
			// PLAIN-OPTIONAL — the third presence mode, added by Phase 7. An `optional: true` row may simply be
			// absent, and absence skips the kind check below rather than reaching the fallthrough refusal. This
			// branch is DELIBERATELY placed after presentIff and basisConditional and before the fallthrough:
			// ahead of the fallthrough it must be, or an optional row is refused for being absent; behind the
			// two conditional modes it must be, or a row carrying both would silently lose its condition.
			//
			// IT CHANGES NOTHING FOR ANY OTHER ROW. A row without `optional` still reaches the fallthrough and
			// is still refused on absence — that existing behaviour is the invariant, not a side effect, and it
			// has its own red twin (mark a required row optional and the absence test goes red).
			continue;
		} else if (value === undefined) {
			return refuseWith(`bridgeDeclaration is missing required key '${propertyName}'`, `declare ${propertyName} (${contractEntry.kind}); absent is absent, never defaulted (SPEC §4.1)`);
		}
		const reason = KIND_CHECKER_REGISTRY[contractEntry.kind](value, { propertyName, contractEntry, bridgeDeclaration });
		if (reason !== '') {
			return refuseWith(`bridgeDeclaration '${propertyName}' ${reason}`, `fix ${propertyName} in the plugin's declaration object`);
		}
	}
	// cross-key rules
	// The rendering VARIANT is named by VARIANT_BY_BASIS_AND_PREDICATE_RULE for EVERY basis, so no run ever falls back
	// on an implied renderer, and an unregistered (basis, rule) pair is refused here rather than at the first judged
	// subject. A basis that also REQUIRES the declaration key (derived) must declare the same value: the plugin
	// restating what the registry says is redundant on purpose — the redundancy is what makes a disagreement visible
	// instead of letting one of the two silently win (RULING §11.1).
	const variantResolved = judgePromptVariantFor({ bridgeDeclaration });
	if (variantResolved.error) {
		return refuseWith(`bridgeDeclaration ${variantResolved.error}`, `every (matchBasis, predicateRule) pair a plugin may declare has a row (${listAsText(Object.keys(VARIANT_BY_BASIS_AND_PREDICATE_RULE))} are registered bases); add the row, never a default`);
	}
	if (bridgeDeclaration.judgePromptVariant !== undefined && bridgeDeclaration.judgePromptVariant !== variantResolved.judgePromptVariant) {
		return refuseWith(`bridgeDeclaration judgePromptVariant '${bridgeDeclaration.judgePromptVariant}' disagrees with VARIANT_BY_BASIS_AND_PREDICATE_RULE for (matchBasis '${bridgeDeclaration.matchBasis}', predicateRule '${bridgeDeclaration.predicateSource.predicateRule}'), which names '${variantResolved.judgePromptVariant}'`, 'the registry is the authority; declare the same variant or change the rule — a run never chooses between two answers');
	}
	// ⟪lane JEVQ⟫ owningConstructDefinitionSource is REQUIRED iff the resolved variant renders the owning construct's
	// definition, FORBIDDEN otherwise: a variant that does not render it would read the declaration for nothing.
	const variantRendersOwningDefinition = OWNING_CONSTRUCT_DEFINITION_VARIANT_LIST.indexOf(variantResolved.judgePromptVariant) !== -1;
	if (variantRendersOwningDefinition && bridgeDeclaration.owningConstructDefinitionSource === undefined) {
		return refuseWith(`bridgeDeclaration resolves to variant '${variantResolved.judgePromptVariant}', which renders the owning construct's definition, and declares no owningConstructDefinitionSource`, `declare where the definition is read ({ kind: 'ownerNodeProperty', ownerReferencePropertyName, definitionPropertyName }) or that the standard has none ({ kind: 'none', reason }); there is no default`);
	}
	if (!variantRendersOwningDefinition && bridgeDeclaration.owningConstructDefinitionSource !== undefined) {
		return refuseWith(`bridgeDeclaration declares owningConstructDefinitionSource, and its variant '${variantResolved.judgePromptVariant}' does not render an owning-construct definition`, 'remove the key; nothing would read it');
	}
	// A neighbourVote owner property chooses which neighbours reorder the pool. A property the plugin BLINDS is
	// withheld from the judge, so it must not steer the pool either. Checked after the walk, where
	// blindingDeclaration has already passed its own row.
	const neighbourVoteDeclaration = isPlainObject(bridgeDeclaration.candidateRetrieval) ? bridgeDeclaration.candidateRetrieval.neighbourVote : null;
	if (isPlainObject(neighbourVoteDeclaration) && bridgeDeclaration.blindingDeclaration.indexOf(neighbourVoteDeclaration.owner.property) !== -1) {
		return refuseWith(`bridgeDeclaration candidateRetrieval.neighbourVote.owner.property '${neighbourVoteDeclaration.owner.property}' is named in blindingDeclaration`, 'a blinded property may not choose the neighbours that reorder the pool; declare another owner property or stop blinding it (SPEC-bridgeRevision §5)');
	}
	// materialisationFanout (phase B4a): admitted only where the acquisition row says so, because only there is a subject
	// one graph node, and only there does a record carry its leaf's instances; elsewhere the key would freeze nothing.
	if (bridgeDeclaration.materialisationFanout !== undefined && SOURCE_ACQUISITION_REGISTRY[bridgeDeclaration.matchBasis].admitsMaterialisationFanout !== true) {
		return refuseWith(`bridgeDeclaration carries materialisationFanout, which matchBasis '${bridgeDeclaration.matchBasis}' does not admit`, 'fan-out writes one subject node\'s answer to its instances; only a basis whose row sets admitsMaterialisationFanout has such subjects');
	}
	// ⟪ctdlHub P6⟫ declaredTargetRuleList: present exactly where the acquisition row requires it (a declared bridge), absent elsewhere
	const ruleListPresence = SOURCE_ACQUISITION_REGISTRY[bridgeDeclaration.matchBasis].declaredTargetRuleListPresence;
	if (ruleListPresence === 'required' && bridgeDeclaration.declaredTargetRuleList === undefined) {
		return refuseWith(`bridgeDeclaration is missing declaredTargetRuleList, which matchBasis '${bridgeDeclaration.matchBasis}' REQUIRES`, 'a declared bridge resolves every raw target by its declared namespace expansion rule; nothing is guessed (WORKORDER-P6 rules)');
	}
	if (ruleListPresence === 'forbidden' && bridgeDeclaration.declaredTargetRuleList !== undefined) {
		return refuseWith(`bridgeDeclaration carries declaredTargetRuleList, which matchBasis '${bridgeDeclaration.matchBasis}' FORBIDS`, 'only a declared bridge resolves targets to base nodes by rule; the key would be read by nothing');
	}
	// ⟪zeroBacklog lane C⟫ a rule kind the basis does not admit is refused by name (declared identity: stableIdTemplate alone)
	const admittedRuleKindList = SOURCE_ACQUISITION_REGISTRY[bridgeDeclaration.matchBasis].declaredTargetRuleKindList;
	const unadmittedRuleIndex = admittedRuleKindList === null || bridgeDeclaration.declaredTargetRuleList === undefined ? -1 : bridgeDeclaration.declaredTargetRuleList.findIndex((oneRule) => admittedRuleKindList.indexOf(oneRule.ruleKind) === -1);
	if (unadmittedRuleIndex !== -1) {
		return refuseWith(`bridgeDeclaration declaredTargetRuleList rule ${unadmittedRuleIndex} ruleKind '${bridgeDeclaration.declaredTargetRuleList[unadmittedRuleIndex].ruleKind}', which matchBasis '${bridgeDeclaration.matchBasis}' does not admit`, `the basis admits ${admittedRuleKindList.join(', ')} (SOURCE_ACQUISITION_REGISTRY declaredTargetRuleKindList)`);
	}
	// judgmentPartition (phase B4p): it splits the instance list fan-out reads, so it requires fan-out (phase B4a), and
	// through it the acquisition row's admission; its label renders only if the subject allow-list names the line it
	// renders under; and a property it reads must not be one the plugin blinds, because a blinded property reads as
	// absent, and an absent rule property would quietly partition the subjects the rule exists to keep whole.
	const partitionDeclaration = bridgeDeclaration.judgmentPartition;
	if (partitionDeclaration !== undefined) {
		if (bridgeDeclaration.materialisationFanout === undefined) {
			return refuseWith('bridgeDeclaration carries judgmentPartition without materialisationFanout', 'a partition splits the instance list fan-out reads, one instance edge for both; declare materialisationFanout, or drop the partition');
		}
		if (bridgeDeclaration.renderingAllowList.subject.indexOf(partitionDeclaration.renderedPropertyName) === -1) {
			return refuseWith(`bridgeDeclaration judgmentPartition.renderedPropertyName '${partitionDeclaration.renderedPropertyName}' is not in renderingAllowList.subject`, 'the judge must be told which partition it is judging; add the name to the subject allow-list');
		}
		const blindedReadName = [partitionDeclaration.instanceObjectPropertyName, partitionDeclaration.unpartitionedSubjectRule === null ? null : partitionDeclaration.unpartitionedSubjectRule.propertyName].find((oneName) => oneName !== null && bridgeDeclaration.blindingDeclaration.indexOf(oneName) !== -1);
		if (blindedReadName !== undefined) {
			return refuseWith(`bridgeDeclaration judgmentPartition reads property '${blindedReadName}', which blindingDeclaration names`, 'a blinded property is removed from every view the run reads; partition on a property the plugin does not blind');
		}
	}
	if (PRODUCER_KIND_BY_MATCH_BASIS[bridgeDeclaration.matchBasis] !== bridgeDeclaration.producerKind) {
		return refuseWith(`bridgeDeclaration producerKind '${bridgeDeclaration.producerKind}' disagrees with matchBasis '${bridgeDeclaration.matchBasis}' (which is '${PRODUCER_KIND_BY_MATCH_BASIS[bridgeDeclaration.matchBasis]}')`, 'declared AND checked so build.js can never infer the block suffix (RULING A1)');
	}
	const resolved = resolveChannels({ bridgeDeclaration, bundleDirPath });
	if (resolved.error) {
		return refuseWith(resolved.error, 'declared-but-broken is a refusal on every build (FF §5.4); fix the channel declaration or the bundle');
	}
	return { channelResolutionByKey: resolved.channelResolutionByKey };
};

// ---------------------------------------------------------------------
// BRIDGE_HOOK_CONTRACT + validateBridgeHooks({ bridgeHooks, bridgeDeclaration }) → Error | null
// ---------------------------------------------------------------------
const BRIDGE_HOOK_CONTRACT = Object.freeze({
	// `required` is now ROW-DRIVEN: the acquisition row for the declaration's matchBasis names which hooks it
	// requires and which it forbids (RULING §11.9/§11.11). A documentary basis requires both; a derived basis
	// forbids both. basisConditional marks the rows that read the registry instead of a fixed boolean.
	walkSourceAssertions: Object.freeze({ basisConditional: true, arity: 2 }),
	subjectStableIdFor: Object.freeze({ basisConditional: true, arity: 2 }),
	nominateCandidates: Object.freeze({ required: false, arity: 2, declaredBy: 'nominate' }),
	walkEvidence: Object.freeze({ required: false, arity: 2, declaredBy: 'walkEvidence' }),
});
const HOOK_NAME_LIST = Object.freeze(Object.keys(BRIDGE_HOOK_CONTRACT));

const validateBridgeHooks = ({ bridgeHooks, bridgeDeclaration } = {}) => {
	const acquisitionRow = isPlainObject(bridgeDeclaration) ? SOURCE_ACQUISITION_REGISTRY[bridgeDeclaration.matchBasis] : undefined;
	if (!isPlainObject(bridgeHooks)) {
		return refuse.byName({ moduleName, what: `bridgeHooks is ${bridgeHooks === null ? 'null' : `a ${typeof bridgeHooks}`}`, where: 'a plugin file exports { bridgeDeclaration, bridgeHooks }; bridgeHooks is { walkSourceAssertions, subjectStableIdFor, …optional evidence hooks }' });
	}
	const unknownHook = Object.keys(bridgeHooks).find((oneName) => HOOK_NAME_LIST.indexOf(oneName) === -1);
	if (unknownHook !== undefined) {
		return refuse.byName({ moduleName, what: `bridgeHooks carries unknown hook '${unknownHook}'`, where: `BRIDGE_HOOK_CONTRACT names ${listAsText(HOOK_NAME_LIST)}; no resolve/classify/judge/freeze/write/export/run hook exists (SPEC §4.2)` });
	}
	for (let hookIndex = 0; hookIndex < HOOK_NAME_LIST.length; hookIndex++) {
		const hookName = HOOK_NAME_LIST[hookIndex];
		const contractEntry = BRIDGE_HOOK_CONTRACT[hookName];
		const hook = bridgeHooks[hookName];
		const declaredTrue = contractEntry.declaredBy !== undefined && isPlainObject(bridgeDeclaration) && isPlainObject(bridgeDeclaration.evidenceHooksDeclared) && bridgeDeclaration.evidenceHooksDeclared[contractEntry.declaredBy] === true;
		const requiredByRow = contractEntry.basisConditional === true && acquisitionRow !== undefined && acquisitionRow.requiredHookNameList.indexOf(hookName) !== -1;
		const forbiddenByRow = contractEntry.basisConditional === true && acquisitionRow !== undefined && acquisitionRow.forbiddenHookNameList.indexOf(hookName) !== -1;
		if (forbiddenByRow && hook !== undefined) {
			return refuse.byName({ moduleName, what: `bridgeHooks carries hook '${hookName}', which matchBasis '${isPlainObject(bridgeDeclaration) ? bridgeDeclaration.matchBasis : '?'}' FORBIDS`, where: 'this acquisition never calls that hook; a hook that is never called is dead code pretending to be a contract — remove it' });
		}
		if (hook === undefined) {
			if (requiredByRow) {
				// the `what` wording is deliberately UNCHANGED from when this was an unconditional `required: true`.
				// The hook genuinely is required — the acquisition row only decides FOR WHICH BASIS — so changing the
				// refusal text would have churned 21 gate conjuncts to say the same thing. The basis rides in `where`.
				return refuse.byName({ moduleName, what: `bridgeHooks is missing required hook '${hookName}'`, where: `matchBasis '${isPlainObject(bridgeDeclaration) ? bridgeDeclaration.matchBasis : '?'}' requires it: every plugin on this basis supplies ${hookName}(args, callback) — arity 2` });
			}
			if (declaredTrue) {
				return refuse.byName({ moduleName, what: `evidenceHooksDeclared.${contractEntry.declaredBy} is true but hook '${hookName}' is absent`, where: 'declare it false or supply the hook (BR-016)' });
			}
			continue;
		}
		// this refusal is about EVIDENCE hooks specifically — the ones gated by evidenceHooksDeclared — so it keys
		// on `declaredBy`, the thing that actually makes a hook an evidence hook. It used to key on
		// `!contractEntry.required`, which was the same set only by coincidence; the moment the two mandatory
		// hooks became row-driven rather than `required: true`, that coincidence broke and they started being
		// refused for needing an evidenceHooksDeclared entry that does not exist for them.
		if (contractEntry.declaredBy !== undefined && !declaredTrue) {
			return refuse.byName({ moduleName, what: `hook '${hookName}' is present but evidenceHooksDeclared.${contractEntry.declaredBy} is not true`, where: 'an undeclared hook is refused (BR-016); declare it true' });
		}
		if (typeof hook !== 'function') {
			return refuse.byName({ moduleName, what: `hook '${hookName}' is a ${typeof hook}, not a function`, where: `${hookName}(args, callback)` });
		}
		if (hook.length !== contractEntry.arity) {
			return refuse.byName({ moduleName, what: `hook '${hookName}' has arity ${hook.length}; the contract declares ${contractEntry.arity} (one named-argument object plus the callback)`, where: 'a positional signature looks exactly like this' });
		}
	}
	return null;
};

// ---------------------------------------------------------------------
// forbiddenSubstrateReason({ pluginFilePath }) → '' | reason — a static scan of the plugin's SOURCE TEXT
// ---------------------------------------------------------------------
const forbiddenSubstrateReason = ({ pluginFilePath }) => {
	if (!isNonEmptyString(pluginFilePath) || !fs.existsSync(pluginFilePath)) {
		return `pluginFilePath ${JSON.stringify(pluginFilePath)} is not on disk`;
	}
	const sourceText = fs.readFileSync(pluginFilePath, 'utf8');
	const requireHit = FORBIDDEN_REQUIRE_LIST.find((oneToken) => new RegExp(`require\\([^)]*${oneToken.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`).test(sourceText));
	if (requireHit !== undefined) {
		return `plugin ${path.basename(pluginFilePath)} requires forbidden substrate '${requireHit}' (BR-111; SPEC §4.2)`;
	}
	const functionHit = FORBIDDEN_FUNCTION_NAME_LIST.find((oneName) => new RegExp(`(function\\s+${oneName}\\b|\\b${oneName}\\s*[:=]\\s*(\\(|function|async)|\\b${oneName}\\s*\\([^)]*\\)\\s*\\{)`).test(sourceText));
	if (functionHit !== undefined) {
		return `plugin ${path.basename(pluginFilePath)} defines forbidden function '${functionHit}' (SPEC §4.2)`;
	}
	const tokenHit = FORBIDDEN_SOURCE_TOKEN_LIST.find((oneToken) => sourceText.indexOf(oneToken) !== -1);
	if (tokenHit !== undefined) {
		return `plugin ${path.basename(pluginFilePath)} source carries forbidden token '${tokenHit.trim()}' (BG-CONTAIN)`;
	}
	return '';
};

// declarationDigest — sha256 over the CANONICAL declaration (sorted keys) — a changed label table or column
// map is a different generation (SPEC §7.1)
const canonicalJsonText = (value) => {
	if (Array.isArray(value)) {
		return `[${value.map(canonicalJsonText).join(',')}]`;
	}
	if (isPlainObject(value)) {
		return `{${Object.keys(value)
			.sort()
			.map((oneName) => `${JSON.stringify(oneName)}:${canonicalJsonText(value[oneName])}`)
			.join(',')}}`;
	}
	return JSON.stringify(value);
};

// ⟪odite DR⟫ pairingKindRunRefusal — the run's gate between the two pairing kinds: '' or the refusal text. The plugin's declaration
// and the recipe (run config) must state the SAME kind (absent = hub on both), and a citation must be matchBasis 'declared', so a
// citation can never reach the judge, a hub-card pool or a term-card pool (those are chosen by matchBasis), and a hub pairing can
// never pass itself off as a citation. Pure, so its test needs no graph.
const pairingKindRunRefusal = ({ bridgeDeclaration, runConfig } = {}) => {
	const declaredPairingKind = bridgeDeclaration.pairingKind === undefined ? 'hub' : bridgeDeclaration.pairingKind;
	const recipePairingKind = runConfig.pairingKind === undefined ? 'hub' : runConfig.pairingKind;
	if (declaredPairingKind !== recipePairingKind) {
		return `plugin '${bridgeDeclaration.bridgeName}' is a ${declaredPairingKind} pairing but the recipe runs it as a ${recipePairingKind} pairing`;
	}
	if (declaredPairingKind === CITATION_PAIRING_KIND && bridgeDeclaration.matchBasis !== 'declared') {
		return `plugin '${bridgeDeclaration.bridgeName}' is a citation pairing with matchBasis '${bridgeDeclaration.matchBasis}'; a citation is matchBasis 'declared' only (it judges nothing and reads no hub card)`;
	}
	return '';
};

module.exports = {
	BRIDGE_DECLARATION_CONTRACT,
	DERIVED_PLUGIN_PER_STANDARD_KEY_LIST,
	BRIDGE_HOOK_CONTRACT,
	HOOK_NAME_LIST,
	KIND_CHECKER_REGISTRY,
	MATCH_BASIS_LIST,
	PRODUCER_KIND_LIST,
	PRODUCER_KIND_BY_MATCH_BASIS,
	SOURCE_ACQUISITION_REGISTRY,
	SOURCE_ACQUISITION_ROW_KEY_LIST,
	SUBJECT_GROUP_PRODUCER_KIND_LIST,
	POOL_PRODUCER_KIND_LIST,
	EDGE_SHAPE_KIND_LIST,
	SUBJECT_SOURCE_KIND_LIST,
	JUDGE_PROMPT_VARIANT_LIST,
	JUDGE_CATEGORY_LIST,
	PREDICATE_RULE_CATEGORY_TABLE_V1,
	PREDICATE_RULE_JUDGE_SLOT_V1,
	JUDGE_PREDICATE_RULE_LIST,
	NO_JUDGE_PREDICATE_RULE,
	VARIANT_BY_BASIS_AND_PREDICATE_RULE,
	OWNING_CONSTRUCT_DEFINITION_VARIANT_LIST,
	VARIANT_BY_CHOICE_QUESTION_FORM,
	CHOICE_QUESTION_FORM_NAME_LIST,
	judgePromptVariantFor,
	RENDERING_NEVER_NAME_LIST,
	neverRenderedNameListFor,
	PREDICATE_SOURCE_KIND_VALIDATOR_REGISTRY,
	RESOLUTION_LIST,
	PREDICATE_SOURCE_KIND_LIST,
	PREDICATE_ASSERTED_BY_LIST,
	PREDICATE_ASSERTED_BY_BY_SOURCE_KIND,
	LABEL_DISPOSITION_LIST,
	TUPLE_FIELD_LIST,
	DECLARABLE_TUPLE_FIELD_LIST,
	TUPLE_RANGE_FIELD_LIST,
	RETIRED_TUPLE_FIELD_REASON_BY_NAME,
	TUPLE_LIST_FIELD_LIST,
	SOURCE_KIND_LIST,
	CHANNEL_TIER_LIST,
	CHANNEL_DISPOSITION_LIST,
	COLUMN_CLASSIFICATION_LIST_NAME_LIST,
	SUBJECT_IDENTITY_KIND_LIST,
	EVIDENCE_HOOK_NAME_LIST,
	RUN_CONFIG_KEY_LIST,
	CITATION_PAIRING_KIND,
	PAIRING_KIND_LIST,
	pairingKindRunRefusal,
	RUN_REPORT_RESULT_KEYS,
	RUN_REPORT_OPTIONAL_RESULT_KEYS,
	WALK_ASSERTION_FORBIDDEN_KEY_LIST,
	WALK_ASSERTION_KEY_LIST,
	CHANNEL_REPORT_KEY_LIST,
	FORBIDDEN_REQUIRE_LIST,
	FORBIDDEN_FUNCTION_NAME_LIST,
	FORBIDDEN_SOURCE_TOKEN_LIST,
	validateBridgeDeclaration,
	validateBridgeHooks,
	BRIDGE_TARGET_CONTRACT,
	validateBridgeTarget,
	forbiddenSubstrateReason,
	resolveChannels,
	parseCsvHeaderLine,
	decodeBytes,
	canonicalJsonText,
	isPlainObject,
	moduleName,
};
