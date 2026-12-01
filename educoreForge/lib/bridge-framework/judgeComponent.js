'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// judgeComponent.js — judgeOne: frame → cache → ask → verify → record (SPEC-bridgeFramework-v1.md §5.6;
// RULINGS BF1, R5; BR-065..069, BR-120, BR-122). FRAMEWORK-OWNED; a plugin cannot reach it.
//
//   judgeOne({ question, judgeClient, judgmentCache, matchForensics, budget, pairKey, generation, debugMark,
//              reaskPromptRefusalFor }, cb)
//     reaskPromptRefusalFor(reaskUserPrompt) → '' | refusal text — the caller's prompt identifier scan, applied to the
//                one rationale re-ask before it is sent (the first prompt was scanned by the caller before judgeOne)
//     question = renderQuestion's result ({ systemPrompt, userPrompt, promptHash, renderedPoolStableIdList,
//                choiceEnum, rendererVersion, judgePredicateRule }) — the pool ALREADY sorted by stableId by the caller
//     judgeConfigCacheDigest = null | sha256 hex — the caller's digest of the judge configuration its block header
//                states (blockRecordsJudgeConfig), folded into the cache key; null when the block states none
//     → { chosenCardStableId | null, choice, category, rationale, confidence | null, promptHash, cacheHit,
//         judgeModel, discardedPredicateKeyCount, attempts, usage } plus predicate under a rule with a predicate slot
//
// The judge's REAL return is llmClient/debugJudge's { choice, model, attempts, category, rationale, usage, … }
// where `choice` is an ORDINAL string from choiceEnum ('1'..'N' | 'NONE'). The question names the predicate rule
// the judge answers under (question.judgePredicateRule), which is handed to the provider as the schema to send.
// Under categoryTable-v1 there is NO predicate slot and none is added (RULING BF1, which governs categoryTable-v1
// only: SPEC §9 A11): a stray `predicate` key on the return is DISCARDED and COUNTED (BG-P6 b). Under judgeSlot-v1
// the slot is VERIFIED (phase B3b, 2026-09-28): predicate is exactly the abstain value when choice is NONE, and one of the pick
// values otherwise; absent, out of the offered values, or on the wrong side of that rule, it is REFUSED by name.
// This component maps the ordinal through renderedPoolStableIdList — the ONE authority — to chosenCardStableId;
// 'NONE' is an abstention (null). A choice outside choiceEnum, or a category / rationale absent or blank, is
// REFUSED by name, never defaulted. confidence is DERIVED from category by CONFIDENCE_BAND_TABLE.
//
// Cache (BR-069, BR-120): key (promptHash, model, rendererVersion); a hit is RE-VERIFIED (its chosenStableId
// present in the CURRENT rendered list) else it is STALE: served from its supersession for this pool, re-asked only on
// the caller's staleHitReaskApproved, else refused (⟪F-4, Build 3⟫; until then it was refused with no re-ask, whatever this
// line said); putJudgment BEFORE delivery with exactly
// { choice, category, rationale, chosenStableId } (what judgment-cache.js putJudgment REQUIRES), plus predicate
// under a rule with a predicate slot (the abstain value on an abstention, so a hit rebuilds the same judgment and
// passes the same verification); a put failure is FATAL. ⟪B3b, 2026-09-28⟫ When the caller passes a judgeConfigCacheDigest,
// the key's model half is '<model>#judgeConfig:<digest>', so a judgment is served only under the judge
// configuration its block states (B2 stand-down item 1). With null the key is exactly what it always was.
// A DEBUG client (debugMark set) reads NO cache and writes NO row (the hazard debugJudge.js names: "no debug values in the cache"). Forensics: matchForensics.appendRecord with the prompt inline,
// renderedPoolStableIdList beside the ordinal, usage, latency-free (no clock in the framework — BG-DET).
// Budget: a DECLARED per-run maxJudgmentCount HALTS by name; the counter lives in the caller's run scope.
// ⟪spend ledger R1, 2026-10-21⟫ Spend: every forensic record carries a spendRecord (lib/spend-ledger/spendRecord.js) for ITS
// attempt, priced by the caller's spendPricer, and the result carries spendRecordList (a refused-then-re-asked unit has
// two) for the bridge's judgeSpend. latencyMs is the number build.js's metering wrapper stamped on the client's return:
// this file still reads no clock. The calls that filled a cache row ride BESIDE its key (judgment-cache's sidecar), so
// the key is what it was; a hit prices what it saved from them.

const path = require('path');
const refuse = require(path.join(__dirname, '..', 'forge-framework', 'refuse'));
const { ABSTAIN_TOKEN } = require('./evidenceRenderer');
const { confidenceForCategory, ABSTAIN_CATEGORY, PICK_CATEGORY_LIST } = require('./confidenceBandTable');
const { PREDICATE_FIELD_BY_PREDICATE_RULE } = require(path.join(__dirname, '..', '..', 'apps', 'graph-builder', 'apps', 'bridge-maker', 'lib', 'selectCandidateSchema'));
const { judgeSummaryRefusal } = require(path.join(__dirname, '..', 'vocabulary', 'vocabulary'));
const spendRecordLib = require(path.join(__dirname, '..', 'spend-ledger', 'spendRecord'));
const contentAddress = require(path.join(__dirname, '..', 'content-address', 'content-address'))();

// judgeSummaryOf — ⟪campaign P3, W-B-3 (V1-C08)⟫ the provider's own numbers, carried VERBATIM from its return to the cache
// row, the forensic record and the frozen record. An ABSENT member is null (a provider that reports none); a present one
// must pass vocabulary.judgeSummaryRefusal AND its probability map must name exactly the options this question offered —
// a partial map is refused by name (it would let a reader take a missing option for a zero).
// → { judgeSummary } | { error }
const judgeSummaryOf = ({ clientReturn, question }) => {
	const judgeSummary = clientReturn.judgeSummary === undefined ? null : clientReturn.judgeSummary;
	const shapeRefusal = judgeSummaryRefusal(judgeSummary);
	if (shapeRefusal) {
		return { error: refuse.byName({ moduleName, what: `the judge client returned ${shapeRefusal}`, where: 'vocabulary.JUDGE_SUMMARY_FIELD_LIST (W-B-3)' }) };
	}
	if (judgeSummary !== null && JSON.stringify(Object.keys(judgeSummary.judgeProbabilityByChoice).sort()) !== JSON.stringify(question.choiceEnum.slice().sort())) {
		return { error: refuse.byName({ moduleName, what: `the judge's probability map names [${Object.keys(judgeSummary.judgeProbabilityByChoice).sort().join(', ')}] but the question offered [${question.choiceEnum.slice().sort().join(', ')}]`, where: 'judgeProbabilityByChoice covers every offered option exactly; a partial map is refused (W-B-3)' }) };
	}
	return { judgeSummary };
};

// JUDGE_CONFIG_CACHE_MODEL_SEPARATOR — joins the judge's model to the digest of its configuration in the cache key
// (phase B3b, 2026-09-28). The shipped providers' namespaced models use ':' and '@' and never '#', so a folded key does not collide
// with an unfolded one.
const JUDGE_CONFIG_CACHE_MODEL_SEPARATOR = '#judgeConfig:';
const JUDGE_CONFIG_CACHE_DIGEST_RE = /^[0-9a-f]{64}$/;
const cacheModelFor = ({ model, judgeConfigCacheDigest }) => (judgeConfigCacheDigest === null ? model : `${model}${JUDGE_CONFIG_CACHE_MODEL_SEPARATOR}${judgeConfigCacheDigest}`);

// predicateVerdictFor — the predicate slot, by the rule's PREDICATE_FIELD_BY_PREDICATE_RULE row (phase B3b, 2026-09-28). A null row
// (categoryTable-v1) keeps RULING BF1: the answer gains nothing and the caller's count of a stray key stands. A
// field row verifies the judge's value: present, one of the offered values, the abstain value exactly when the
// judge abstained. Each violation is refused by its own name.
const predicateVerdictFor = ({ predicateField, clientReturn, isAbstention, discardedPredicateKeyCount }) => {
	if (predicateField === null) {
		return { predicateByFieldName: {}, discardedPredicateKeyCount };
	}
	const offeredValue = clientReturn[predicateField.fieldName];
	if (!isNonBlank(offeredValue)) {
		return { error: refuse.byName({ moduleName, what: `the judge returned choice '${clientReturn.choice}' with no ${predicateField.fieldName} (${JSON.stringify(offeredValue)})`, where: `the ${predicateField.fieldName} slot is required on every answer: one of ${predicateField.pickValueList.join(', ')} for a pick, '${predicateField.abstainValue}' for ${ABSTAIN_TOKEN}` }) };
	}
	if (predicateField.offeredValueList.indexOf(offeredValue) === -1) {
		return { error: refuse.byName({ moduleName, what: `the judge returned ${predicateField.fieldName} '${offeredValue}', which is not one of the offered values (${predicateField.offeredValueList.join(', ')})`, where: 'a predicate outside the schema enum is refused, never mapped to a neighbour' }) };
	}
	if (isAbstention && offeredValue !== predicateField.abstainValue) {
		return { error: refuse.byName({ moduleName, what: `the judge abstained (${ABSTAIN_TOKEN}) but returned ${predicateField.fieldName} '${offeredValue}'`, where: `an abstention names no relation: ${predicateField.fieldName} is '${predicateField.abstainValue}' exactly when choice is ${ABSTAIN_TOKEN}` }) };
	}
	if (!isAbstention && offeredValue === predicateField.abstainValue) {
		return { error: refuse.byName({ moduleName, what: `the judge picked ordinal ${clientReturn.choice} but returned ${predicateField.fieldName} '${offeredValue}'`, where: `a pick names its relation: ${predicateField.fieldName} is '${predicateField.abstainValue}' exactly when choice is ${ABSTAIN_TOKEN}` }) };
	}
	return { predicateByFieldName: { [predicateField.fieldName]: offeredValue }, discardedPredicateKeyCount: 0 };
};

// ⟪B2 DEFECT #5 found by the FIRST REAL BATCH-2 JUDGMENTS — RULING SABLE_RIVER 2026-08-17 14:10⟫ The pattern
// gains a capturing group for the NUMBER, because the rule is about the CHOICE and the old check was about
// the whole rationale.
//
// BR-067's own sentence is "a rationale names the CHOICE by hub key + name". Batch 2 died on a rationale that
// did exactly that and was refused anyway: pick ordinal 1, and the only ordinal anywhere in the text was
// ELEVEN — a candidate the judge REJECTED and named while explaining why it ruled it out ("Candidate 11 is the
// organization's own email address value rather than the contact person's"). Naming a rejected candidate by
// number to contrast it is lawful and is GOOD rationale; the gate was refusing the judge for showing its work.
//
// Worse, the fault was UNRECOVERABLE: the re-ask instruction is scoped to the CHOSEN candidate ("name the
// chosen candidate by its hub key and name") while the check was scoped to the whole text, so a compliant
// model could not satisfy it by complying. A bounded retry cannot converge when its instruction is narrower
// than the predicate it must satisfy — which is why this killed a run instead of costing one call.
//
// RULED: refuse ONLY when a matched ordinal EQUALS clientReturn.choice. The same batch proved the gate is
// still needed and still bites — PositionTitle named "Candidate 10", which WAS its pick, was refused,
// re-asked once and recovered clean. The gate's real target and its false positive are separated by exactly
// one question: does the named ordinal equal the pick?
const ORDINAL_RATIONALE_RE = /\b(candidate|option|choice)\s+#?(\d+)\b/gi;

// rationaleNamesOwnChoiceByOrdinal — TRUE only when the rationale refers by NUMBER to the very candidate it
// picked. The regex is /g and therefore stateful, so a fresh exec loop runs per call and lastIndex never
// leaks between judgments (a shared /g regex silently skipping every other match is its own classic fault).
const rationaleNamesOwnChoiceByOrdinal = ({ rationale, choice }) => {
	if (typeof rationale !== 'string' || typeof choice !== 'string') {
		return false;
	}
	const pattern = new RegExp(ORDINAL_RATIONALE_RE.source, 'gi');
	let oneMatch = pattern.exec(rationale);
	while (oneMatch !== null) {
		if (oneMatch[2] === choice) {
			return true;
		}
		oneMatch = pattern.exec(rationale);
	}
	return false;
};

// ⟪RULING 14:55 (e)⟫ BR-067's PURPOSE is a rationale that is LEGIBLE INDEPENDENT OF POOL ORDER — a reader
// holding the frozen block, where the pool has been canonicalised and the ordinals are gone, must still be
// able to tell which card was chosen and why. Policing the ordinal was a proxy for that, and D4 showed the
// proxy failing on the natural English construction for a comparison: "candidate 12 is X, making candidate
// 5's context the better match" names BOTH sides the same way, which is how people write contrasts.
//
// So the test is now the purpose itself: does the rationale name the pick BY ITS RENDERED NAME? If yes it is
// legible without the pool, and an ordinal alongside is harmless surplus. Only a rationale that identifies
// its pick ONLY by number is refused — which still catches the bare "picked candidate 10 because it looked
// right" the gate exists for.
//
// Whole-name and case-insensitive: a name is matched as a contiguous run, not word-by-word, so "Organization
// Identifier" is not satisfied by a rationale that merely says "organization" somewhere.
const rationaleNamesPickOnlyByOrdinal = ({ rationale, choice, pickName }) => {
	if (!rationaleNamesOwnChoiceByOrdinal({ rationale, choice })) {
		return false;
	}
	if (!isNonBlank(pickName)) {
		// no rendered name to look for: the old, stricter rule stands rather than a silent pass
		return true;
	}
	return String(rationale).toLowerCase().indexOf(String(pickName).toLowerCase()) === -1;
};

// ⟪RULING 13:15⟫ ABSENT_CATEGORY_MARK — recorded in reportedCategoryOnAbstain when the model omitted the
// category on an abstention. It is a RECORD OF AN ABSENCE, not a category: it never reaches the band table
// (an abstention has confidence null) and it is never a value a model can supply.
const ABSENT_CATEGORY_MARK = 'absent';

const isPlainObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
const isNonBlank = (value) => typeof value === 'string' && value.trim() !== '';
// sortedJsonText — JSON with object members in sorted order, so two judgment payloads compare by content and not by
// the order their writers happened to build them in (W-B-7's alreadyPresent comparison)
const sortedJsonText = (candidate) => JSON.stringify(candidate, (unusedName, member) => (isPlainObject(member) ? Object.keys(member).sort().reduce((sortedObject, memberName) => ({ ...sortedObject, [memberName]: member[memberName] }), {}) : member));

// mapChoiceToStableId — the ordinal → the rendered list; refuses anything outside choiceEnum
const mapChoiceToStableId = ({ choice, choiceEnum, renderedPoolStableIdList }) => {
	if (typeof choice !== 'string' || choiceEnum.indexOf(choice) === -1) {
		return { error: refuse.byName({ moduleName, what: `the judge returned choice ${JSON.stringify(choice)}, which is not in choiceEnum [${choiceEnum.join(', ')}]`, where: 'an ordinal outside the rendered pool (or a non-ordinal) is refused, never clamped (BR-066)' }) };
	}
	if (choice === ABSTAIN_TOKEN) {
		return { chosenCardStableId: null };
	}
	const ordinal = Number(choice);
	const chosenCardStableId = renderedPoolStableIdList[ordinal - 1];
	if (typeof chosenCardStableId !== 'string') {
		return { error: refuse.byName({ moduleName, what: `ordinal ${choice} names no rendered candidate (${renderedPoolStableIdList.length} rendered)`, where: 'renderedPoolStableIdList is the one authority for the pick' }) };
	}
	return { chosenCardStableId };
};

// judgmentFromReturn — validate the client's return and derive the record fields
const judgmentFromReturn = ({ clientReturn, question, isDebugClient }) => {
	if (!isPlainObject(clientReturn)) {
		return { error: refuse.byName({ moduleName, what: `the judge client returned ${JSON.stringify(clientReturn)}`, where: 'rerank calls back { choice, model, attempts, category, rationale, usage, … }' }) };
	}
	const mapped = mapChoiceToStableId({ choice: clientReturn.choice, choiceEnum: question.choiceEnum, renderedPoolStableIdList: question.renderedPoolStableIdList });
	if (mapped.error) {
		return { error: mapped.error };
	}
	const discardedPredicateKeyCount = Object.prototype.hasOwnProperty.call(clientReturn, 'predicate') ? 1 : 0;
	const predicateField = PREDICATE_FIELD_BY_PREDICATE_RULE[question.judgePredicateRule];
	if (mapped.chosenCardStableId === null) {
		// ⟪B2 DEFECT found by the FIRST REAL JUDGMENT — RULING SABLE_RIVER 2026-08-16 (B3, "B2 DEFECT found by the first REAL
		// judgment")⟫ The real client's tool schema (apps/graph-builder/apps/bridge-maker/lib/llmClient.js, buildTool — ONE
		// schema, unconditional since JOB 0) makes `category` REQUIRED with CATEGORY_ENUM = SELECT_CATEGORY_ENUM minus 'none' — llmClient's
		// own contract reads "a model reports a category only when it IS making a pick — abstain is expressed through
		// choice='NONE', never through a category value". So a real abstention can NEVER arrive as (NONE, none): the schema
		// FORCES a picking category onto it. The judge component takes the client at its stated contract: on NONE the reported
		// category is SCHEMA-FORCED, not a claim — the abstention is recorded as ABSTAIN_CATEGORY and the raw value is
		// PRESERVED (reportedCategoryOnAbstain: on the returned judgment, the frozen record and the forensic record — nothing
		// discarded). A category OUTSIDE the picking set stays refused by name (an unknown token is not schema-forced noise);
		// a PICK carrying ABSTAIN_CATEGORY stays refused below. llmClient.js is byte-untouched (RULING BF1).
		// ⟪B2 DEFECT #4 found by the FIRST REAL BATCH-1 JUDGMENTS — RULING SABLE_RIVER 2026-08-17 13:15⟫ The
		// SAME seam, one step further out. llmClient's select_candidate tool declares `required: ['choice']` —
		// category and rationale are OPTIONAL BY THE SCHEMA'S OWN CONTRACT — and its CATEGORY_ENUM is the
		// picking set with 'none' removed, so the schema offers a model NO WAY to say "none". A model that
		// abstains honestly and omits the category it has nothing to assert therefore arrives here as
		// category: undefined, and the old blanket BR-066 check refused it and killed the build with no
		// re-ask. Batch 0's three abstentions survived only because those returns happened to carry a
		// schema-forced picking category; the omission is permitted on every call, so it fires at random.
		//
		// RULED: on an abstention an ABSENT category is NOT a defect. It normalises to ABSTAIN_CATEGORY and
		// the ABSENCE ITSELF IS THE RECORD — reportedCategoryOnAbstain carries ABSENT_CATEGORY_MARK, never a
		// fabricated category and never a silent null that would be indistinguishable from the model having
		// answered 'none' outright. Three states stay three states.
		//
		// The mark must SURVIVE THE JUDGMENT CACHE. putJudgment stores reportedCategoryOnAbstain in the
		// category slot so a cache hit reconstructs the identical judgment, and a hit re-enters this same
		// function — so ABSENT_CATEGORY_MARK has to be ACCEPTED on the way back in or a cached abstention
		// would be refused by the very code that wrote it, and the frozen block from a cached run would
		// differ from the block from a fresh one. A model can never supply this token itself: llmClient's
		// extractor returns undefined for anything outside CATEGORY_ENUM, so it can only arrive from our own
		// cache.
		// ⟪2026-09-10, OCEAN_SUMMIT, TQ-authorised⟫ SUPERSEDES the "can NEVER arrive as (NONE, none)" sentence
		// above: selectCandidateSchema now OFFERS the abstain category, so a real client's abstention arrives
		// as (NONE, none) by design and takes the `category === ABSTAIN_CATEGORY` arm below (reportedCategoryOnAbstain
		// null). The two older arrivals — absent, and schema-forced picking category — remain accepted for
		// judgments frozen or cached before this date. Three states are now the three the model can actually say.
		const categoryIsAbsent = !isNonBlank(clientReturn.category) || clientReturn.category === ABSENT_CATEGORY_MARK;
		if (!isNonBlank(clientReturn.rationale)) {
			// RULED: an abstention with NO rationale earns the SAME single bounded re-ask as the ordinal case.
			// The flag is what askOnce reads; a second malformed return still refuses by name.
			return { error: refuse.byName({ moduleName, what: `the judge abstained (${ABSTAIN_TOKEN}) with rationale ${clientReturn.rationale === undefined ? 'absent' : 'blank'}`, where: 'an abstention states why nothing matched; it earns ONE bounded re-ask, then is refused (BR-066, RULING 13:15)' }), absentAbstainRationale: true };
		}
		if (!categoryIsAbsent && clientReturn.category !== ABSTAIN_CATEGORY && PICK_CATEGORY_LIST.indexOf(clientReturn.category) === -1) {
			return { error: refuse.byName({ moduleName, what: `the judge abstained (${ABSTAIN_TOKEN}) but reported category '${clientReturn.category}', which is neither '${ABSTAIN_CATEGORY}' nor a picking category (${PICK_CATEGORY_LIST.join(', ')})`, where: `an abstention carries category '${ABSTAIN_CATEGORY}' — or, from the real client's evidence schema, a schema-forced picking category, preserved as reportedCategoryOnAbstain` }) };
		}
		const abstentionPredicateVerdict = predicateVerdictFor({ predicateField, clientReturn, isAbstention: true, discardedPredicateKeyCount });
		if (abstentionPredicateVerdict.error) {
			return { error: abstentionPredicateVerdict.error };
		}
		const abstentionSummary = judgeSummaryOf({ clientReturn, question });
		if (abstentionSummary.error) {
			return { error: abstentionSummary.error };
		}
		return { judgeSummary: abstentionSummary.judgeSummary, sourceElementIdeaList: clientReturn.sourceElementIdeaList, candidateIdeaList: clientReturn.candidateIdeaList, sortedCandidateList: clientReturn.sortedCandidateList, ideaCoverage: clientReturn.ideaCoverage, chosenCardStableId: null, choice: clientReturn.choice, category: ABSTAIN_CATEGORY, reportedCategoryOnAbstain: categoryIsAbsent ? ABSENT_CATEGORY_MARK : clientReturn.category === ABSTAIN_CATEGORY ? null : clientReturn.category, rationale: clientReturn.rationale, confidence: null, ...abstentionPredicateVerdict.predicateByFieldName, discardedPredicateKeyCount: abstentionPredicateVerdict.discardedPredicateKeyCount };
	}
	// A PICK is unchanged: it asserts something about a candidate, so it carries both a category and a
	// rationale or it is refused. Only the abstention arm was ever the defect.
	if (!isNonBlank(clientReturn.category) || !isNonBlank(clientReturn.rationale)) {
		return { error: refuse.byName({ moduleName, what: `the judge returned choice '${clientReturn.choice}' with category ${JSON.stringify(clientReturn.category)} / rationale ${clientReturn.rationale === undefined ? 'undefined' : 'blank'}`, where: 'a pick or abstention without category and rationale is refused (BR-066)' }) };
	}
	if (clientReturn.category === ABSTAIN_CATEGORY) {
		return { error: refuse.byName({ moduleName, what: `the judge picked ordinal ${clientReturn.choice} but reported category '${ABSTAIN_CATEGORY}'`, where: 'a pick carries a picking category' }) };
	}
	const band = confidenceForCategory(clientReturn.category);
	if (band.error) {
		return { error: refuse.byName({ moduleName, what: band.error, where: 'CONFIDENCE_BAND_TABLE is the closed set of categories' }) };
	}
	// the rationale must name the choice by hub key + name, never by ordinal — checked lexically for a REAL
	// judge; the DEBUG double's rationale self-announces INVALID_DEBUG and names ordinals BY DESIGN
	// (its rationale text is unchanged, RULING BF1) — exempt, and every debug edge is flagged anyway
	const pickName = Array.isArray(question.renderedPoolNameList) ? question.renderedPoolNameList[Number(clientReturn.choice) - 1] : undefined;
	if (!isDebugClient && rationaleNamesPickOnlyByOrdinal({ rationale: clientReturn.rationale, choice: clientReturn.choice, pickName })) {
		return { error: refuse.byName({ moduleName, what: `the judge's rationale identifies its pick ONLY by ORDINAL (candidate ${clientReturn.choice}); the rendered name ${JSON.stringify(pickName === undefined ? null : pickName)} appears nowhere in it (${JSON.stringify(clientReturn.rationale.slice(0, 120))})`, where: 'a rationale must be legible without the pool: name the pick. An ordinal ALONGSIDE the name is lawful, and naming a REJECTED candidate by number to contrast it is lawful (BR-067, RULING 14:55)' }), ordinalRationale: true };
	}
	const pickPredicateVerdict = predicateVerdictFor({ predicateField, clientReturn, isAbstention: false, discardedPredicateKeyCount });
	if (pickPredicateVerdict.error) {
		return { error: pickPredicateVerdict.error };
	}
	const pickSummary = judgeSummaryOf({ clientReturn, question });
	if (pickSummary.error) {
		return { error: pickSummary.error };
	}
	return { judgeSummary: pickSummary.judgeSummary, sourceElementIdeaList: clientReturn.sourceElementIdeaList, candidateIdeaList: clientReturn.candidateIdeaList, sortedCandidateList: clientReturn.sortedCandidateList, ideaCoverage: clientReturn.ideaCoverage, chosenCardStableId: mapped.chosenCardStableId, choice: clientReturn.choice, category: clientReturn.category, rationale: clientReturn.rationale, confidence: band.confidence, ...pickPredicateVerdict.predicateByFieldName, discardedPredicateKeyCount: pickPredicateVerdict.discardedPredicateKeyCount };
};

// ⟪RULING 13:15⟫ REASK_INSTRUCTION_BY_FAULT — the bounded re-ask is now TWO faults, so the instruction is a
// registry keyed by fault name rather than a branch. Each builds the whole re-ask prompt from the ORIGINAL
// userPrompt, never from the re-asked one, so a second re-ask could not compound instructions even if the
// budget allowed it (it does not). The absent-rationale text must not touch clientReturn.rationale — it is
// undefined in exactly that case, and the ordinal text's .slice would throw.
const REASK_INSTRUCTION_BY_FAULT = Object.freeze({
	// the instruction now matches the predicate EXACTLY — it names the pick's own ordinal and says plainly that
	// referring to OTHER candidates by number is fine. An instruction narrower than its check cannot converge.
	ordinalRationale: ({ question, clientReturn }) => `${question.userPrompt}\n\nRESTATE YOUR RATIONALE: your previous rationale (${JSON.stringify(clientReturn.rationale.slice(0, 200))}) identified your choice ONLY by its number, candidate ${clientReturn.choice}. Restate it naming the candidate you chose by its NAME, so the reason is readable without the numbered list. When you CONTRAST two candidates, name BOTH of them by their names, never by number. Keep the same choice unless you have a reason to change it.`,
	absentAbstainRationale: ({ question }) => `${question.userPrompt}\n\nSTATE YOUR REASON: you answered ${ABSTAIN_TOKEN} — none of the candidates — but gave no rationale. State briefly why none of the candidates means the same thing as the source element. Keep the same answer unless you have a reason to change it.`,
});
const REASKABLE_FAULT_NAME_LIST = Object.freeze(Object.keys(REASK_INSTRUCTION_BY_FAULT));
const reaskableFaultNameOf = (judged) => REASKABLE_FAULT_NAME_LIST.find((oneFaultName) => judged[oneFaultName] === true);

// ⟪F-4, Build 3, 2026-11-30⟫ cachedJudgmentIsCurrent — a remembered judgment still names, at its ordinal, the card it chose in
// the CURRENT rendered pool (or it abstained). The ONE predicate for a cache hit, a supersession and cacheStatusFor.
const cachedJudgmentIsCurrent = ({ remembered, question }) =>
	(remembered.chosenStableId === null && remembered.choice === ABSTAIN_TOKEN) ||
	(typeof remembered.chosenStableId === 'string' && question.renderedPoolStableIdList[Number(remembered.choice) - 1] === remembered.chosenStableId);

// renderedPoolDigestFor — a supersession's fourth address part: the content address of the rendered pool, in rendered order
const renderedPoolDigestFor = (renderedPoolStableIdList) => contentAddress.blockIdForText(JSON.stringify(renderedPoolStableIdList));

// ⟪R08-B2, Build 3, ruled 2026-11-30⟫ JUDGMENT_ANSWER_FIELD_LIST — what makes two stored payloads THE SAME JUDGMENT: the pick, its
// card, its category and its relation. A rationale or the judge's own numbers in other words are not a different answer.
const JUDGMENT_ANSWER_FIELD_LIST = Object.freeze(['choice', 'chosenStableId', 'category', 'predicate']);
const sameAnswer = ({ storedJudgment, putPayload }) => isPlainObject(storedJudgment) && JUDGMENT_ANSWER_FIELD_LIST.every((fieldName) => JSON.stringify(storedJudgment[fieldName]) === JSON.stringify(putPayload[fieldName]));

// ⟪F-4, Build 3⟫ CACHE_STATUS_NAME_LIST / cacheStatusFor — what a question would meet in the cache, asking nobody and writing
// nothing: the bridge's pre-pass counts and prices its stale hits with it BEFORE any paid call. staleFillingSpendCallList is what
// the stale row's answer cost (null when the row predates the filling-spend sidecar: the caller names it unpriced, never zero).
//   cacheStatusFor({ question, judgeClient, judgmentCache, judgeConfigCacheDigest }, cb(errString, { cacheStatus, staleFillingSpendCallList }))
//
// THE JUDGMENT CACHE SEAM (the shape judgeOne and cacheStatusFor are handed; lib/judgment-cache is the forge's, educore's
// rosettaJobStore.judgmentCacheFor another):
//   getJudgment({ promptHash, model, rendererVersion }, cb(errString, { judgment | null, fillingSpendCallList? }))   required
//   putJudgment({ promptHash, model, rendererVersion, generation, judgment, fillingSpendCallList }, cb(errString, { stored, alreadyPresent }))   required
//   getSupersedingJudgment({ ...address, renderedPoolDigest }, cb(errString, { judgment | null, fillingSpendCallList }))   optional, with
//   putSupersedingJudgment({ ...address, renderedPoolDigest, generation, judgment, supersededJudgment, fillingSpendCallList }, cb(errString, { stored, alreadyPresent }))
//   A cache without the two supersession members cannot hold a re-asked stale hit, so for it every stale hit is refused by name.
const CACHE_STATUS_NAME_LIST = Object.freeze(['miss', 'hit', 'supersededHit', 'staleHit']);
const cacheStatusFor = ({ question, judgeClient, judgmentCache, judgeConfigCacheDigest } = {}, callback) => {
	if (!isPlainObject(question) || !Array.isArray(question.renderedPoolStableIdList) || typeof question.promptHash !== 'string' || typeof question.rendererVersion !== 'string') {
		callback(refuse.byName({ moduleName, what: 'question is not a renderQuestion result', where: 'cacheStatusFor takes { question, judgeClient, judgmentCache, judgeConfigCacheDigest }' }).message);
		return;
	}
	if (!judgeClient || typeof judgeClient.model !== 'string' || !judgmentCache || typeof judgmentCache.getJudgment !== 'function') {
		callback(refuse.byName({ moduleName, what: 'judgeClient or judgmentCache is absent', where: 'cacheStatusFor reads the cache a real judge would read' }).message);
		return;
	}
	if (judgeConfigCacheDigest !== null && !JUDGE_CONFIG_CACHE_DIGEST_RE.test(String(judgeConfigCacheDigest))) {
		callback(refuse.byName({ moduleName, what: `judgeConfigCacheDigest is ${JSON.stringify(judgeConfigCacheDigest)}`, where: 'null or the sha256 hex the caller folds into the key — there is no default' }).message);
		return;
	}
	const cacheAddress = { promptHash: question.promptHash, model: cacheModelFor({ model: judgeClient.model, judgeConfigCacheDigest }), rendererVersion: question.rendererVersion };
	judgmentCache.getJudgment(cacheAddress, (getError, cached) => {
		if (getError) {
			callback(`${moduleName}: getJudgment failed for promptHash ${question.promptHash}: ${getError}`);
			return;
		}
		if (!cached || cached.judgment === null || cached.judgment === undefined) {
			callback('', { cacheStatus: 'miss', staleFillingSpendCallList: null });
			return;
		}
		if (cachedJudgmentIsCurrent({ remembered: cached.judgment, question })) {
			callback('', { cacheStatus: 'hit', staleFillingSpendCallList: null });
			return;
		}
		const staleFillingSpendCallList = cached.fillingSpendCallList === undefined ? null : cached.fillingSpendCallList;
		if (typeof judgmentCache.getSupersedingJudgment !== 'function') {
			callback('', { cacheStatus: 'staleHit', staleFillingSpendCallList });
			return;
		}
		judgmentCache.getSupersedingJudgment({ ...cacheAddress, renderedPoolDigest: renderedPoolDigestFor(question.renderedPoolStableIdList) }, (supersessionError, superseding) => {
			if (supersessionError) {
				callback(`${moduleName}: getSupersedingJudgment failed for promptHash ${question.promptHash}: ${supersessionError}`);
				return;
			}
			callback('', superseding.judgment === null || superseding.judgment === undefined ? { cacheStatus: 'staleHit', staleFillingSpendCallList } : { cacheStatus: 'supersededHit', staleFillingSpendCallList: null });
		});
	});
};

const judgeOne = ({ question, judgeClient, judgmentCache, matchForensics, budget, pairKey, generation, debugMark, reaskPromptRefusalFor, judgeConfigCacheDigest, spendPricer, staleHitReaskApproved } = {}, callback) => {
	if (!isPlainObject(question) || !Array.isArray(question.renderedPoolStableIdList) || !Array.isArray(question.choiceEnum) || typeof question.promptHash !== 'string') {
		callback(refuse.byName({ moduleName, what: 'question is not a renderQuestion result', where: 'judgeOne takes { question, judgeClient, judgmentCache, matchForensics, budget, pairKey, generation, debugMark, reaskPromptRefusalFor, judgeConfigCacheDigest }' }).message);
		return;
	}
	// The renderer version comes FROM THE QUESTION, not from a module constant (RULING §11.1: each rendering
	// variant carries its own version). It is half of the judgment-cache key and it is stamped on every
	// forensic record, so a run whose question could not name its renderer would silently file its judgments
	// under another variant's version. NAMED DEVIATION from PLAN §0's "judgeComponent.js is UNCHANGED": no
	// judging behaviour moves — not the ordinal mapping, not ORDINAL_RATIONALE_RE, not the one re-ask, not the
	// abstention normalisation, not the band table. Only the provenance stamp stops being a constant.
	if (typeof question.rendererVersion !== 'string' || question.rendererVersion === '') {
		callback(refuse.byName({ moduleName, what: 'the question carries no rendererVersion', where: 'renderQuestion returns the version of the variant that rendered it; it is the cache key half and the forensic stamp — there is no default' }).message);
		return;
	}
	// ⟪B3b, 2026-09-28⟫ the rule the judge answers under comes FROM THE QUESTION too: its variant names it, and it decides the
	// schema the provider sends and how the answer's predicate is verified
	if (!Object.prototype.hasOwnProperty.call(PREDICATE_FIELD_BY_PREDICATE_RULE, question.judgePredicateRule)) {
		callback(refuse.byName({ moduleName, what: `the question names judgePredicateRule ${JSON.stringify(question.judgePredicateRule)}, which is not a PREDICATE_FIELD_BY_PREDICATE_RULE row (${Object.keys(PREDICATE_FIELD_BY_PREDICATE_RULE).join(', ')})`, where: 'renderQuestion returns the rule of the variant that rendered it — there is no default' }).message);
		return;
	}
	if (judgeConfigCacheDigest !== null && !JUDGE_CONFIG_CACHE_DIGEST_RE.test(String(judgeConfigCacheDigest))) {
		callback(refuse.byName({ moduleName, what: `judgeConfigCacheDigest is ${JSON.stringify(judgeConfigCacheDigest)}`, where: 'the caller passes null (its block states no judge configuration) or the sha256 hex of the configuration it states — there is no default' }).message);
		return;
	}
	// ⟪F-4, Build 3⟫ the operator's approval to re-ask a stale hit, decided by the caller (bridge-framework's pre-pass counts and
	// prices a bridge's stale hits against --approveStaleHitReask). ABSENT IS NOT APPROVED: a caller that says nothing (educore's
	// Rosetta, every caller written before this) keeps today's refusal, so a paid re-ask is never automatic.
	if (staleHitReaskApproved !== undefined && typeof staleHitReaskApproved !== 'boolean') {
		callback(refuse.byName({ moduleName, what: `staleHitReaskApproved is ${JSON.stringify(staleHitReaskApproved)}`, where: 'true (the operator approved this bridge\'s stale-hit re-asks), false, or absent (not approved)' }).message);
		return;
	}
	if (!judgeClient || typeof judgeClient.rerank !== 'function' || typeof judgeClient.model !== 'string') {
		callback(refuse.byName({ moduleName, what: 'judgeClient is absent or does not answer rerank / carry model', where: 'spec.inferenceConfig.llmClient — the real Anthropic client or the debug judge (build.js resolveInferenceConfig)' }).message);
		return;
	}
	if (!isPlainObject(budget) || !Number.isInteger(budget.maxJudgmentCount) || budget.maxJudgmentCount < 1 || typeof budget.judgmentCountSoFar !== 'number') {
		callback(refuse.byName({ moduleName, what: `budget is ${JSON.stringify(budget)}`, where: 'budget = { maxJudgmentCount (declared, ≥1), judgmentCountSoFar } — a run declares its ceiling; there is no default' }).message);
		return;
	}
	const isDebugClient = debugMark !== undefined && debugMark !== null;
	if (!isDebugClient && (!judgmentCache || typeof judgmentCache.getJudgment !== 'function' || typeof judgmentCache.putJudgment !== 'function')) {
		callback(refuse.byName({ moduleName, what: 'judgmentCache is absent or lacks getJudgment/putJudgment', where: 'a real-judge run needs the judgment cache (BR-069)' }).message);
		return;
	}
	if (!matchForensics || typeof matchForensics.appendRecord !== 'function') {
		callback(refuse.byName({ moduleName, what: 'matchForensics is absent or lacks appendRecord', where: 'every judgment lands in the forensic trail (BR-122)' }).message);
		return;
	}
	// the predicate slot's value, when the rule has one, carried into and back out of the cache under the field's name
	const questionPredicateField = PREDICATE_FIELD_BY_PREDICATE_RULE[question.judgePredicateRule];
	const predicateByFieldNameOf = (judgmentLike) => (questionPredicateField === null || judgmentLike[questionPredicateField.fieldName] === undefined ? {} : { [questionPredicateField.fieldName]: judgmentLike[questionPredicateField.fieldName] });
	const cacheKey = { promptHash: question.promptHash, model: cacheModelFor({ model: judgeClient.model, judgeConfigCacheDigest }), rendererVersion: question.rendererVersion };
	if (!isDebugClient && (!spendPricer || typeof spendPricer.usdFor !== 'function')) {
		callback(refuse.byName({ moduleName, what: 'spendPricer is absent', where: 'a real-judge run prices every call it makes (build.js loads it from [spendLedger].spendPricingFilePath); there is no default' }).message);
		return;
	}

	// ⟪spend ledger R1⟫ the unit's paid attempts, in order: { spendCallList, latencyMs } as the client returned them. The FIRST
	// may be a refused attempt that was re-asked; the LAST is the answer delivered. A hit makes none.
	const attemptSpendList = [];
	let hitFillingSpendCallList = null;
	const attemptSpendRecordFor = (attemptSpend) => spendRecordLib.judgeSpendRecordFor({ judgeName: judgeClient.name, judgeModel: judgeClient.model, spendCallList: attemptSpend.spendCallList, latencyMs: attemptSpend.latencyMs, cacheHit: false, isDebugClient, spendPricer });
	const deliveredSpendRecordFor = ({ cacheHit }) => (cacheHit ? spendRecordLib.judgeSpendRecordFor({ judgeName: judgeClient.name, judgeModel: judgeClient.model, cacheHit: true, fillingSpendCallList: hitFillingSpendCallList, isDebugClient, spendPricer }) : attemptSpendRecordFor(attemptSpendList[attemptSpendList.length - 1]));
	// every paid call of the unit, refused attempt included: what it cost to fill the cache row
	const unitSpendCallList = () => attemptSpendList.reduce((soFar, attemptSpend) => soFar.concat(attemptSpend.spendCallList), []);

	// ⟪RULING 14:10, from my own forensic-fidelity note⟫ reaskUserPrompt — the ACCEPTED record logged
	// question.userPrompt, the ORIGINAL, even when the answer it carries was given to the RE-ASK prompt. The
	// trail therefore showed a rationale beside text the judge never saw, and the second attempt's actual
	// question was recoverable from nowhere. The original STAYS in userPrompt (it is the promptHash's preimage
	// and the cache key's basis); the re-ask text rides beside it, null when there was no re-ask, so a reader
	// can always see the text that was actually answered.
	// ⟪F-4, Build 3⟫ staleHitReasked / servedFromSupersession say which of the two new kinds of unit this is, on the result only (the
	// bridge counts each under its own word; the forensic record's declared shape is unchanged). ⟪R08-B2⟫ deliveredJudgment is the
	// stored first writer's judgment when it is delivered in place of this ask's: the trail still records `judgment`, the answer
	// this ask's judge actually gave.
	const deliver = ({ judgment, deliveredJudgment, cacheHit, attempts, usage, reaskUserPrompt, staleHitReasked, servedFromSupersession }) => {
		const delivered = deliveredSpendRecordFor({ cacheHit });
		if (delivered.error) {
			callback(delivered.error);
			return;
		}
		// the refused attempt's record (if any) came first; the bridge's judgeSpend adds each
		const spendRecordList = attemptSpendList.length > 1 ? [attemptSpendRecordFor(attemptSpendList[0]).spendRecord, delivered.spendRecord] : [delivered.spendRecord];
		matchForensics.appendRecord(
			{
				pairKey,
				generation,
				record: {
					promptHash: question.promptHash,
					rendererVersion: question.rendererVersion,
					judgeModel: judgeClient.model,
					decisionAlgorithm: judgeClient.decisionAlgorithm === undefined ? null : judgeClient.decisionAlgorithm,
					systemPrompt: question.systemPrompt,
					userPrompt: question.userPrompt,
					reaskUserPrompt: reaskUserPrompt === undefined ? null : reaskUserPrompt,
					renderedPoolStableIdList: question.renderedPoolStableIdList,
					choice: judgment.choice,
					chosenCardStableId: judgment.chosenCardStableId,
					category: judgment.category,
					reportedCategoryOnAbstain: judgment.reportedCategoryOnAbstain === undefined ? null : judgment.reportedCategoryOnAbstain,
					// ⟪v3, 2026-09-11⟫ the judge's own ranking of every candidate, recorded verbatim. It is the
					// artifact that lets a later study ask whether a wrong answer was a JUDGMENT failure (the right
					// card was ranked low) or a RETRIEVAL failure (it was never there) — a question this system has
					// never been able to answer about its own misses.
					sourceElementIdeaList: judgment.sourceElementIdeaList === undefined ? null : judgment.sourceElementIdeaList,
					candidateIdeaList: judgment.candidateIdeaList === undefined ? null : judgment.candidateIdeaList,
					sortedCandidateList: judgment.sortedCandidateList === undefined ? null : judgment.sortedCandidateList,
					// W-B-8 (V1-S89): the coverage a text judge computed for its own pick, required of the model by the schema
					// and extracted by llmClient/Ollama, was dropped here. Null where none was reported (Jev, debug, a cache hit).
					ideaCoverage: judgment.ideaCoverage === undefined ? null : judgment.ideaCoverage,
					rationale: judgment.rationale,
					// W-B-3: the judge's own numbers, verbatim (null for a provider that reports none)
					judgeSummary: judgment.judgeSummary,
					confidence: judgment.confidence,
					cacheHit,
					attempts,
					usage: usage === undefined ? null : usage,
					spendRecord: delivered.spendRecord,
					// ⟪B3b, 2026-09-28⟫ the verified predicate, only under a rule with a predicate slot
					...predicateByFieldNameOf(judgment),
					discardedPredicateKeyCount: judgment.discardedPredicateKeyCount,
					reaskCount: judgment.reaskCount === undefined ? 0 : judgment.reaskCount,
				},
			},
			(forensicsError) => {
				if (forensicsError) {
					callback(`${moduleName}: forensic record failed for promptHash ${question.promptHash}: ${forensicsError}`);
					return;
				}
				callback('', { ...(deliveredJudgment === undefined ? judgment : deliveredJudgment), promptHash: question.promptHash, cacheHit, judgeModel: judgeClient.model, attempts, usage: usage === undefined ? null : usage, spendRecordList, staleHitReasked: staleHitReasked === true, servedFromSupersession: servedFromSupersession === true });
			},
		);
	};

	// askLive(supersession) — supersession is null for a plain miss, or { supersessionAddress, supersededJudgment } for an
	// approved stale hit (F-4, Build 3), whose answer is stored beside the old row
	const askLive = (supersession) => {
		if (budget.judgmentCountSoFar >= budget.maxJudgmentCount) {
			callback(refuse.byName({ moduleName, what: `the run's declared maxJudgmentCount (${budget.maxJudgmentCount}) is reached before promptHash ${question.promptHash}`, where: 'the budget guard HALTS the run by name; it never trims the pool or the subject list (BR-069, BR-120)' }).message);
			return;
		}
		budget.judgmentCountSoFar += 1;
		// ⟪B2 DEFECT #2 found by the FIRST REAL JUDGMENTS — RULING SABLE_RIVER 2026-08-16 (B3, "bounded rationale re-ask")⟫ a real
		// model, despite the system prompt, sometimes names its pick by ORDINAL in the rationale (BR-067 refuses that — the
		// rationale must name the hub key + name so it survives any re-rendering). Refusing the whole RUN for prose was
		// disproportionate: the PICK is authoritative through renderedPoolStableIdList + choice. So: on an ordinal-rationale answer
		// the component (1) writes the REFUSED attempt to forensics FIRST (a refusal we cannot read is not evidence — before this
		// ruling the text was lost), (2) RE-ASKS ONCE with the refusal appended to the user prompt, (3) accepts the restated answer
		// (attempts 2 — the ACCEPTED answer is what the cache stores under the ORIGINAL promptHash, so replay stays deterministic),
		// (4) refuses BY NAME a second violation. BR-067 stands; the re-ask is counted (rationaleReaskCount) in the run report.
		const askOnce = ({ userPrompt, reaskCount }, askCallback) => {
			const reaskRefusal = reaskCount > 0 ? reaskPromptRefusalFor(userPrompt) : '';
			if (reaskRefusal) {
				askCallback(reaskRefusal);
				return;
			}
			judgeClient.rerank({ systemPrompt: question.systemPrompt, userPrompt, choiceEnum: question.choiceEnum, predicateRule: question.judgePredicateRule, toolCandidateNoun: question.toolCandidateNoun, choiceQuestion: question.choiceQuestion }, (rerankError, clientReturn) => {
				if (rerankError) {
					askCallback(`${moduleName}: the judge refused promptHash ${question.promptHash}: ${rerankError}`);
					return;
				}
				attemptSpendList.push({ spendCallList: clientReturn ? clientReturn.spendCallList : undefined, latencyMs: clientReturn ? clientReturn.latencyMs : undefined });
				const attemptSpend = attemptSpendRecordFor(attemptSpendList[attemptSpendList.length - 1]);
				if (attemptSpend.error) {
					askCallback(attemptSpend.error);
					return;
				}
				const judged = judgmentFromReturn({ clientReturn, question, isDebugClient });
				const reaskableFaultName = judged.error ? reaskableFaultNameOf(judged) : undefined;
				if (judged.error && reaskableFaultName !== undefined && reaskCount === 0) {
					// the refused first attempt lands in forensics BEFORE the re-ask, marked as such
					matchForensics.appendRecord(
						{
							pairKey,
							generation,
							record: { promptHash: question.promptHash, rendererVersion: question.rendererVersion, judgeModel: judgeClient.model, decisionAlgorithm: judgeClient.decisionAlgorithm === undefined ? null : judgeClient.decisionAlgorithm, systemPrompt: question.systemPrompt, userPrompt, renderedPoolStableIdList: question.renderedPoolStableIdList, choice: clientReturn.choice, chosenCardStableId: null, category: clientReturn.category, rationale: clientReturn.rationale, confidence: null, cacheHit: false, attempts: clientReturn.attempts, usage: clientReturn.usage === undefined ? null : clientReturn.usage, spendRecord: attemptSpend.spendRecord, refusedAttempt: judged.error.message, reaskFollows: true },
						},
						(forensicsError) => {
							if (forensicsError) {
								askCallback(`${moduleName}: forensic record of the refused attempt failed for promptHash ${question.promptHash}: ${forensicsError}`);
								return;
							}
							budget.judgmentCountSoFar += 1;
							askOnce({ userPrompt: REASK_INSTRUCTION_BY_FAULT[reaskableFaultName]({ question, clientReturn }), reaskCount: 1 }, askCallback);
						},
					);
					return;
				}
				if (judged.error) {
					// ⟪RULING 14:55 (a) THE NET⟫ a rationale-FORM fault refused twice is signalled as its own kind so
					// the caller can name the subject in the block's refusalList and CARRY ON. One stubborn rationale
					// must not discard the other 700 subjects. Everything else still stops the run.
					askCallback(reaskCount === 0 ? judged.error.message : `${judged.error.message} — after ONE re-ask (BR-067; the first attempt is in forensics)`, undefined, reaskCount > 0 && judged.ordinalRationale === true ? { kind: 'rationaleFormRefusedTwice' } : undefined);
					return;
				}
				askCallback('', { judged, clientReturn, reaskCount, answeredUserPrompt: userPrompt });
			});
		};
		askOnce({ userPrompt: question.userPrompt, reaskCount: 0 }, (askError, asked, askFault) => {
			if (askError) {
				callback(askError, undefined, askFault);
				return;
			}
			const { clientReturn, reaskCount } = asked;
			const judged = { ...asked.judged, reaskCount };
			// null when no re-ask happened: the answered prompt IS question.userPrompt and repeating it would
			// double the record's bulk to say nothing
			const reaskUserPrompt = asked.answeredUserPrompt === question.userPrompt ? null : asked.answeredUserPrompt;
			if (isDebugClient) {
				deliver({ judgment: judged, cacheHit: false, attempts: clientReturn.attempts, usage: clientReturn.usage, reaskUserPrompt });
				return;
			}
			// decided = persisted: putJudgment BEFORE delivery, exactly the payload the cache requires
			// W-B-3: judgeSummary rides in the cache row so a HIT freezes the same record text as the fresh judgment did
			const putPayload = { choice: judged.choice, category: judged.reportedCategoryOnAbstain === undefined || judged.reportedCategoryOnAbstain === null ? judged.category : judged.reportedCategoryOnAbstain, rationale: judged.rationale, chosenStableId: judged.chosenCardStableId, judgeSummary: judged.judgeSummary, ...predicateByFieldNameOf(judged) };
			// ⟪F-4, Build 3⟫ an approved stale hit's answer is stored as a SUPERSESSION beside the old row (the old row's address is
			// held, so a plain put would only report alreadyPresent); a plain miss is stored exactly as before
			const putDecided = (putDone) => (supersession === null ? judgmentCache.putJudgment({ ...cacheKey, generation, judgment: putPayload, fillingSpendCallList: unitSpendCallList() }, putDone) : judgmentCache.putSupersedingJudgment({ ...supersession.supersessionAddress, generation, judgment: putPayload, supersededJudgment: supersession.supersededJudgment, fillingSpendCallList: unitSpendCallList() }, putDone));
			const rereadDecided = (rereadDone) => (supersession === null ? judgmentCache.getJudgment(cacheKey, rereadDone) : judgmentCache.getSupersedingJudgment(supersession.supersessionAddress, rereadDone));
			const staleHitReasked = supersession !== null;
			putDecided(
				(putError, putReport) => {
					if (putError) {
						callback(`${moduleName}: putJudgment FAILED for promptHash ${question.promptHash} (FATAL, never a warning): ${putError}`);
						return;
					}
					if (!putReport.alreadyPresent) {
						deliver({ judgment: judged, cacheHit: false, attempts: clientReturn.attempts, usage: clientReturn.usage, reaskUserPrompt, staleHitReasked });
						return;
					}
					// W-B-7 (2026-10-06): another writer stored this address between our miss and our put, and first write
					// wins. ⟪R08-B2, Build 3, ruled 2026-11-30⟫ The ANSWER decides whether that is harmless: the same answer in other
					// words (a rationale, the judge's own numbers) delivers the STORED judgment, so this run freezes what a later
					// cached replay freezes; a different answer would be delivered here and replayed differently later, and halts.
					rereadDecided((rereadError, stored) => {
						if (rereadError) {
							callback(`${moduleName}: getJudgment after an alreadyPresent put failed for promptHash ${question.promptHash}: ${rereadError}`);
							return;
						}
						if (!sameAnswer({ storedJudgment: stored.judgment, putPayload })) {
							callback(`${moduleName}: promptHash ${question.promptHash} was already judged by another writer in this run and the answers differ (first-writer-wins is the cache's rule; this run's answer is discarded, not stored)`);
							return;
						}
						const storedJudged = { ...judged, rationale: stored.judgment.rationale, judgeSummary: stored.judgment.judgeSummary === undefined ? null : stored.judgment.judgeSummary };
						deliver({ judgment: judged, deliveredJudgment: storedJudged, cacheHit: false, attempts: clientReturn.attempts, usage: clientReturn.usage, reaskUserPrompt, staleHitReasked });
					});
				},
			);
		});
	};

	if (isDebugClient) {
		askLive(null);
		return;
	}
	// ⟪F-4, Build 3⟫ a hit whose chosen card is not in today's rendered pool: served from its supersession for this pool when
	// one is stored; else re-asked ONLY when the caller passes the operator's approval; else refused by name, asking nothing
	const staleHitAnswer = ({ remembered }) => {
		const staleRefusalText = refuse.byName({ moduleName, what: `cache hit for promptHash ${question.promptHash} remembers chosenStableId ${JSON.stringify(remembered.chosenStableId)} at ordinal ${remembered.choice}, which is not the CURRENT rendered candidate`, where: `a stale hit is refused, never served (SPEC §5.6 step 2); its paid re-ask runs only on the operator's approval (--approveStaleHitReask=<bridgeName>:<count>)${staleHitReaskApproved === true ? ', and this judgment cache records no supersessions' : ''}` }).message;
		if (typeof judgmentCache.getSupersedingJudgment !== 'function' || typeof judgmentCache.putSupersedingJudgment !== 'function') {
			callback(staleRefusalText);
			return;
		}
		const supersessionAddress = { ...cacheKey, renderedPoolDigest: renderedPoolDigestFor(question.renderedPoolStableIdList) };
		judgmentCache.getSupersedingJudgment(supersessionAddress, (supersessionError, superseding) => {
			if (supersessionError) {
				callback(`${moduleName}: getSupersedingJudgment failed for promptHash ${question.promptHash}: ${supersessionError}`);
				return;
			}
			if (superseding.judgment !== null && superseding.judgment !== undefined) {
				if (!cachedJudgmentIsCurrent({ remembered: superseding.judgment, question })) {
					callback(refuse.byName({ moduleName, what: `the supersession for promptHash ${question.promptHash} over pool ${supersessionAddress.renderedPoolDigest} remembers chosenStableId ${JSON.stringify(superseding.judgment.chosenStableId)} at ordinal ${superseding.judgment.choice}, which is not the CURRENT rendered candidate`, where: 'a supersession is addressed by the very pool it answered over, so it cannot be stale: the row is corrupt' }).message);
					return;
				}
				serveCached({ remembered: superseding.judgment, fillingSpendCallList: superseding.fillingSpendCallList, servedFromSupersession: true });
				return;
			}
			if (staleHitReaskApproved !== true) {
				callback(staleRefusalText);
				return;
			}
			askLive({ supersessionAddress, supersededJudgment: remembered });
		});
	};
	// serveCached — a verified hit (the cache row, or a supersession for this pool), rebuilt through the same verification a fresh answer meets
	const serveCached = ({ remembered, fillingSpendCallList, servedFromSupersession }) => {
		const judged = judgmentFromReturn({ clientReturn: { choice: remembered.choice, category: remembered.category, rationale: remembered.rationale, judgeSummary: remembered.judgeSummary === undefined ? null : remembered.judgeSummary, ...predicateByFieldNameOf(remembered), model: judgeClient.model, attempts: 0 }, question, isDebugClient: false });
		if (judged.error) {
			callback(judged.error.message);
			return;
		}
		hitFillingSpendCallList = fillingSpendCallList === undefined ? null : fillingSpendCallList;
		deliver({ judgment: judged, cacheHit: true, attempts: 0, usage: null, servedFromSupersession });
	};
	judgmentCache.getJudgment(cacheKey, (getError, cached) => {
		if (getError) {
			callback(`${moduleName}: getJudgment failed for promptHash ${question.promptHash}: ${getError}`);
			return;
		}
		if (!cached || cached.judgment === null || cached.judgment === undefined) {
			askLive(null);
			return;
		}
		const remembered = cached.judgment;
		// a hit is RE-VERIFIED: the remembered chosenStableId must be in the CURRENT rendered list (or null with NONE)
		const stillValid = cachedJudgmentIsCurrent({ remembered, question });
		if (!stillValid) {
			staleHitAnswer({ remembered });
			return;
		}
		serveCached({ remembered, fillingSpendCallList: cached.fillingSpendCallList, servedFromSupersession: false });
	});
};

module.exports = { judgeOne, cacheStatusFor, cachedJudgmentIsCurrent, renderedPoolDigestFor, sameAnswer, CACHE_STATUS_NAME_LIST, JUDGMENT_ANSWER_FIELD_LIST, mapChoiceToStableId, judgmentFromReturn, predicateVerdictFor, cacheModelFor, JUDGE_CONFIG_CACHE_MODEL_SEPARATOR, ORDINAL_RATIONALE_RE, rationaleNamesOwnChoiceByOrdinal, rationaleNamesPickOnlyByOrdinal, ABSENT_CATEGORY_MARK, REASK_INSTRUCTION_BY_FAULT, moduleName };
