'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// sssomExporter.js — toSssomTsv (SPEC-bridgeFramework-v1.md §8; Profile §4; RULINGS P7, BF13, 12:05 #9;
// BR-041, BR-046, BR-052..058). A first-class member, run at the end of every re-judge (beside the block in
// the run's output dir; outputPath REQUIRED) and on demand.
//
//   toSssomTsv({ decisionBlock, decisionBlockHash, cardByStableId, curieMap, setLevelSlots, outputPath }, cb)
//     → { outputPath, rowCount, subjectCount, setLevelSlots }
//   setLevelSlots = { mappingProvider: { url, verifiedBy }, subjectSource, subjectSourceVersion, objectSource,
//                     objectSourceVersion, subjectMatchField, objectMatchField, subjectCuriePrefix,
//                     labelTableProvenance | channelAssertionProvenance, authorId?, creatorId? }
//
// Rows: subject_id (the forged stableId VERBATIM — it already begins with subjectCuriePrefix:, RULING BR2), object_id (the card uri), predicate_id (skos:…),
// mapping_justification, object_label, confidence (judged only), subject_source/_version, object_source/
// _version (the curie_map EXPANSION IRIs of the subject and hub prefixes — derived, RULING B3 cp2 (iv)), subject_match_field,
// object_match_field, mapping_tool (+version, judged only), predicate_asserted_by, source_label. The metadata header is
// YAML with EVERY scalar quoted, mapping_set_id a URI, and every non-standard slot/column declared under
// extension_definitions (RULING B3 cp2, sssom-py conformance). mapping_date ONLY when a declared source column supplied it (none in v1 — a mapping_date is
// REFUSED). curie_map declares every non-built-in prefix; propagatable slots condensed to set level (the #
// header block). REFUSES BEFORE WRITING: an undeclared prefix; a banned justification; a mapping_provider not
// recorded as verified (verifiedBy null — never a placeholder); a mapping_date the source did not supply.
// The report carries the SUBJECT census beside the row count (82 same-target shared leaves → fewer rows than
// subjects, by design — RULING 12:05 #9). TSV only in v1.
// FAN-OUT (phase B4c): rows are the materialiser's planned edges (plannedEdgeList), so a record frozen with
// instanceStableIdList yields one row per instance: subject_id is the instance (it must carry the prefix, like any subject)
// and the extension column judged_subject_id names the judged subject; subject_census adds judgedSubjectCount. A block with
// no such record has neither, so its export is unchanged.
// ⟪mappingLayers ML1-a/b, 2026-10-24 (STEEL_BRIDGE; ruled by BRONZE_CROWN)⟫ (1) EVERY row carries record_id, the assertion's public
// identity (vocabulary SSSOM_COLUMN_BY_EDGE_PROPERTY[assertionId]; the same string the materialiser stamps on the edge), all-or-none
// and unique, checked here before writing; record_id is an SSSOM 1.1 slot, so the header then says #sssom_version: "1.1" (and a set
// with no 1.1 slot carries no sssom_version line). (2) ABSTENTIONS ARE EXPORTED: every frozen record with no card (judged and
// abstained, or an orphan) yields one row per from-node (the instances under fan-out) with predicate_id skos:mappingRelation,
// object_id sssom:NoTermFound, mapping_cardinality 1:0 (SSSOM: a NoTermFound object MUST carry 1:0) and the reason in comment;
// the two columns appear only in an export that has such a row. The report counts them (noTermFoundRowCount).

const fs = require('fs');
const path = require('path');
const vocabularyLib = require(path.join(__dirname, '..', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', 'forge-framework', 'refuse'));
const { plannedEdgeList, edgeShapeRowFor } = require('./materialiser');
const { METHOD_BY_RESOLUTION } = require('./materialiser');

const { sssomJustificationRefusal, SSSOM_COLUMN_BY_EDGE_PROPERTY, MAPPING_PROPERTIES, JUDGE_SUMMARY_EDGE_PROPERTY_LIST, LAYER_PRODUCER_KIND, SSSOM_VERSION_FOR_ONE_ONE_SLOTS } = vocabularyLib;
const materialiserLib = require('./materialiser');

const BUILT_IN_PREFIX_LIST = Object.freeze(['skos', 'semapv', 'owl', 'rdfs', 'sssom']);
// the NON-STANDARD slots / columns this exporter emits — every one DECLARED under extension_definitions (SSSOM non-standard
// slots) with a property IRI under the EDUcore namespace; the data is kept, its non-standard status stated
const EXTENSION_SLOT_NAME_LIST = Object.freeze(['mapping_provider_verified_by', 'label_table', 'channel_assertion', 'subject_census', 'source_label', 'predicate_asserted_by']);
const EXTENSION_PROPERTY_BASE = 'https://w3id.org/EDUcore/sssom/extension#';
// FAN-OUT (phase B4c): a block whose records carry instanceStableIdList yields one row per instance edge, and each row names
// the judged subject in this extension column. It exists only in a fanned-out export; any other export is unchanged.
const JUDGED_SUBJECT_COLUMN = 'judged_subject_id';
const MAPPING_SET_ID_URN_BASE = 'urn:educore:decisionBlock:';
const DECLARED_PREDICATE_SLOT_NAME = 'declared_predicate';
const URN_SCHEME_PREFIX = 'urn';
const URN_SCHEME_EXPANSION = 'urn:';
// yamlScalar — every metadata value QUOTED as a YAML double-quoted scalar (JSON string syntax is valid YAML): a bare value
// ending in ':' or containing ': ' is a YAML scanner error, and a real validator parses this header as YAML
const yamlScalar = (value) => JSON.stringify(String(value));
const COLUMN_LIST = Object.freeze([
	'subject_id',
	'predicate_id',
	'object_id',
	'mapping_justification',
	'object_label',
	'confidence',
	'subject_source',
	'subject_source_version',
	'object_source',
	'object_source_version',
	'subject_match_field',
	'object_match_field',
	'mapping_tool',
	'mapping_tool_version',
	'predicate_asserted_by',
	'source_label',
]);
// ⟪campaign P3, W-B-3 / W-B-4⟫ the judge's own numbers and its recorded text, as DECLARED extension columns, each present
// only when some record of the block carries it (as judged_subject_id is present only under fan-out), so a block of a judge
// that reports neither exports exactly what it did before. The column names are vocabulary.SSSOM_COLUMN_BY_EDGE_PROPERTY's.
const JUDGE_SUMMARY_COLUMN_LIST = Object.freeze(JUDGE_SUMMARY_EDGE_PROPERTY_LIST.map((onePropertyName) => SSSOM_COLUMN_BY_EDGE_PROPERTY[onePropertyName]));
const MAPPING_RATIONALE_COLUMN = SSSOM_COLUMN_BY_EDGE_PROPERTY[MAPPING_PROPERTIES.MAPPING_RATIONALE];
// ⟪ML1-a⟫ record_id on EVERY row (an SSSOM 1.1 slot); the abstention columns only in an export that has an abstention row
const RECORD_ID_COLUMN = SSSOM_COLUMN_BY_EDGE_PROPERTY[MAPPING_PROPERTIES.ASSERTION_ID];
const NO_TERM_FOUND_COLUMN_LIST = Object.freeze(['mapping_cardinality', 'comment']);
const ONE_ONE_SLOT_COLUMN_LIST = Object.freeze([RECORD_ID_COLUMN]);
const NO_TERM_FOUND_OBJECT_ID = 'sssom:NoTermFound';
const NO_TERM_FOUND_PREDICATE_ID = 'skos:mappingRelation'; // the SKOS super-property: "no mapping relation of any kind was found"
const NO_TERM_FOUND_CARDINALITY = '1:0';
// a card-less record that names no method of its own (an orphan carries no resolution) takes its block's producer's resolution
const RESOLUTION_BY_PRODUCER_KIND = Object.freeze({ authored: 'specified', inferred: 'judged' });
const OPTIONAL_COLUMN_LIST = Object.freeze([JUDGED_SUBJECT_COLUMN, ...JUDGE_SUMMARY_COLUMN_LIST, MAPPING_RATIONALE_COLUMN, RECORD_ID_COLUMN]);
// every column the vocabulary says an edge property is exported as must be one this exporter writes — checked at load
const unwrittenSssomColumnList = Object.keys(SSSOM_COLUMN_BY_EDGE_PROPERTY).map((onePropertyName) => SSSOM_COLUMN_BY_EDGE_PROPERTY[onePropertyName]).filter((oneColumn) => COLUMN_LIST.indexOf(oneColumn) === -1 && OPTIONAL_COLUMN_LIST.indexOf(oneColumn) === -1);
if (unwrittenSssomColumnList.length) {
	throw new Error(`${moduleName} REFUSED AT LOAD: vocabulary.SSSOM_COLUMN_BY_EDGE_PROPERTY names column(s) this exporter never writes: ${unwrittenSssomColumnList.join(', ')}`);
}
const isPlainObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0;
// SSSOM_SET_SLOT_DISPOSITION_BY_PRODUCER_KIND — which set-level slots each producer carries, as data. Same
// idiom as the write seam's EDGE_PROVIDER_DISPOSITION_BY_PRODUCER_KIND, so the graph edge and the SSSOM row
// cannot drift into disagreeing about whether a mapping had a provider (RULING §11.7 (c)(d), amended 2026-08-17).
const SSSOM_SET_SLOT_DISPOSITION_BY_PRODUCER_KIND = Object.freeze({
	authored: Object.freeze({ mappingProvider: 'required', mappingTool: 'absent', subjectMatchField: 'required' }),
	inferred: Object.freeze({ mappingProvider: 'forbidden', mappingTool: 'required', subjectMatchField: 'omitted' }),
	// ⟪ML1-b, D-PROFILE⟫ a mapping LAYER: curated names its author's registry entry as provider, imported names the source set's id;
	// neither names a tool, and neither matched on a field
	[LAYER_PRODUCER_KIND.CURATED]: Object.freeze({ mappingProvider: 'required', mappingTool: 'absent', subjectMatchField: 'omitted' }),
	[LAYER_PRODUCER_KIND.IMPORTED]: Object.freeze({ mappingProvider: 'required', mappingTool: 'absent', subjectMatchField: 'omitted' }),
});

const prefixOf = (curie) => (typeof curie === 'string' && curie.indexOf(':') > 0 ? curie.slice(0, curie.indexOf(':')) : null);
const tsvCell = (value) => (value === undefined || value === null ? '' : String(value).replace(/[\t\r\n]/g, ' '));

// blockRowsFor — the rows of ONE decision block, as plain objects keyed by column, exactly as the per-block export writes them (⟪ML3-a⟫
// extracted from toSssomTsv, unchanged in behaviour, so the layer-version renderer lib/layer-registry/layerPublication.js builds its rows
// through the SAME code: the G-2 lesson, one expression per fact, never a parallel copy). PURE.
//   → { rowList, noTermFoundPlannedList, subjectSet, judgedSubjectSet, isFannedOut, conditionalColumnList } | { error }
const blockRowsFor = ({ decisionBlock, decisionBlockHash, cardByStableId, setLevelSlots, subjectCuriePrefixList, exportProducerKind, subjectSourceIri, objectSourceIri }) => {
	const refusalTextFor = (what, where) => refuse.byName({ moduleName, what, where }).message;
	const rowList = [];
	const subjectSet = new Set();
	const judgedSubjectSet = new Set();
	// one row per edge the materialiser writes: subject_id is the edge's from-node, which under fan-out is the instance
	const isFannedOut = decisionBlock.decisionRecordList.some((oneRecord) => oneRecord.instanceStableIdList !== undefined);
	const carriesJudgeSummary = decisionBlock.decisionRecordList.some((oneRecord) => oneRecord.judge !== undefined && oneRecord.judge.judgeSummary !== undefined);
	const carriesRationale = decisionBlock.decisionRecordList.some((oneRecord) => oneRecord.judge !== undefined && oneRecord.judge.rationale !== undefined);
	const conditionalColumnList = (isFannedOut ? [JUDGED_SUBJECT_COLUMN] : []).concat(carriesJudgeSummary ? JUDGE_SUMMARY_COLUMN_LIST : []).concat(carriesRationale ? [MAPPING_RATIONALE_COLUMN] : []);
	// ⟪ML1-a⟫ the card-less records, one planned abstention row per from-node; the standard columns are not extensions
	const noTermFoundPlannedList = decisionBlock.decisionRecordList
		.filter((oneRecord) => !(typeof oneRecord.objectStableId === 'string' && oneRecord.objectStableId.length > 0))
		.slice()
		.sort((leftRecord, rightRecord) => (leftRecord.subjectStableId < rightRecord.subjectStableId ? -1 : leftRecord.subjectStableId > rightRecord.subjectStableId ? 1 : 0))
		.reduce((soFar, oneRecord) => soFar.concat((oneRecord.instanceStableIdList === undefined ? [oneRecord.subjectStableId] : oneRecord.instanceStableIdList).map((fromStableId) => ({ record: oneRecord, fromStableId, instanceStableId: oneRecord.instanceStableIdList === undefined ? undefined : fromStableId }))), []);
	const plannedList = plannedEdgeList(decisionBlock.decisionRecordList);
	const recordIdFor = ({ record, instanceStableId, predicateCurie }) =>
		materialiserLib.assertionIdFor({ record, instanceStableId, predicateCurie, decisionBlockHash, sourceStandardName: setLevelSlots.subjectSource, sourceVersion: setLevelSlots.subjectSourceVersion, hubName: setLevelSlots.objectSource, hubVersion: setLevelSlots.objectSourceVersion });
	// ⟪ctdlHub P6⟫ predicate_id per the block's edge shape: skos:<relation> for a match edge, the source's own CURIE verbatim for a
	// declared correspondence (owl:equivalentClass is a lawful SSSOM predicate_id; it is never rewritten into a skos match)
	const shapeLookup = edgeShapeRowFor(decisionBlock);
	if (shapeLookup.error) {
		return { error: shapeLookup.error };
	}
	for (let edgeIndex = 0; edgeIndex < plannedList.length; edgeIndex++) {
		const { record: oneRecord, fromStableId, instanceStableId } = plannedList[edgeIndex];
		// ⟪G-2, adversarial review D4 2026-08-17⟫ RECORD-FIRST, byte-identical to the expression in
		// materialiser.js. Reading the table first relabelled every derived row as CompositeMatching — the
		// justification for "an algorithm chose among candidates", which says nothing about HOW the candidates
		// were proposed — while the block and the graph both carried SemanticSimilarityThresholdMatching. All 520
		// rows disagreed with the artifact they describe. The parallel-table comment two files away claimed the
		// edge and the export "cannot drift into disagreeing about the same fact"; they drifted because only ONE
		// of the two consulted the record. Documentary producers are unaffected: their records carry exactly the
		// table's values, so the two expressions agree byte for byte there.
		const justification = oneRecord.mappingMethod === undefined || oneRecord.mappingMethod === null ? METHOD_BY_RESOLUTION[oneRecord.resolution] : oneRecord.mappingMethod;
		const justificationRefusal = sssomJustificationRefusal(justification);
		if (justificationRefusal) {
			return { error: refusalTextFor(justificationRefusal, 'Profile §4.2') };
		}
		const card = cardByStableId[oneRecord.objectStableId];
		if (!card || !isNonEmptyString(card.uri) || !isNonEmptyString(card.name)) {
			return { error: refusalTextFor(`objectStableId ${oneRecord.objectStableId} has no card with uri and name`, 'object_id is the card uri and object_label its name (MUST)') };
		}
		// subject_id IS the forged stableId VERBATIM — a forged id already carries its standard's prefix
		// (`toy:property/…`, `<standard>:property/…`); prepending would double it (RULING BR2). A stableId that does NOT
		// begin with the declared subjectCuriePrefix is a contract violation and is REFUSED by name, never repaired.
		if (!subjectCuriePrefixList.some((onePrefix) => fromStableId.indexOf(`${onePrefix}:`) === 0)) {
			return { error: refusalTextFor(`subjectStableId '${fromStableId}' does not begin with the declared subjectCuriePrefix '${subjectCuriePrefixList.map((onePrefix) => `${onePrefix}:`).join("' or '")}'`, 'subject_id is the forged stableId verbatim (RULING BR2); the prefix is never prepended and never repaired') };
		}
		const predicateId = shapeLookup.edgeShapeRow.sssomPredicateIdFor(oneRecord.predicate);
		const recordIdentity = recordIdFor({ record: oneRecord, instanceStableId, predicateCurie: predicateId });
		if (recordIdentity.error) {
			return { error: refusalTextFor(`record_id for ${fromStableId} → ${oneRecord.objectStableId}: ${recordIdentity.error}`, 'every row carries record_id, all-or-none (SSSOM 1.1)') };
		}
		subjectSet.add(fromStableId);
		judgedSubjectSet.add(oneRecord.subjectStableId);
		rowList.push({
			[RECORD_ID_COLUMN]: recordIdentity.assertionId,
			subject_id: fromStableId,
			predicate_id: predicateId,
			object_id: card.uri,
			mapping_justification: justification,
			object_label: card.name,
			confidence: oneRecord.resolution === 'judged' ? oneRecord.confidence : '',
			subject_source: subjectSourceIri,
			subject_source_version: setLevelSlots.subjectSourceVersion,
			object_source: objectSourceIri,
			object_source_version: setLevelSlots.objectSourceVersion,
			subject_match_field: setLevelSlots.subjectMatchField,
			object_match_field: setLevelSlots.objectMatchField,
			mapping_tool: oneRecord.resolution === 'judged' ? oneRecord.judge.judgeModel : '',
			mapping_tool_version: oneRecord.resolution === 'judged' ? oneRecord.judge.rendererVersion : '',
			predicate_asserted_by: oneRecord.predicateAssertedBy,
			source_label: oneRecord.sourceLabel === null || oneRecord.sourceLabel === undefined ? '' : oneRecord.sourceLabel,
			[JUDGED_SUBJECT_COLUMN]: oneRecord.subjectStableId,
			...JUDGE_SUMMARY_EDGE_PROPERTY_LIST.reduce((soFar, onePropertyName) => ({ ...soFar, [SSSOM_COLUMN_BY_EDGE_PROPERTY[onePropertyName]]: oneRecord.judge !== undefined && oneRecord.judge.judgeSummary !== undefined ? oneRecord.judge.judgeSummary[onePropertyName] : '' }), {}),
			[MAPPING_RATIONALE_COLUMN]: oneRecord.judge !== undefined && oneRecord.judge.rationale !== undefined ? oneRecord.judge.rationale : '',
		});
	}
	// ⟪ML1-a⟫ the abstention rows: what the producer looked for and did not find, never dropped
	for (let abstentionIndex = 0; abstentionIndex < noTermFoundPlannedList.length; abstentionIndex++) {
		const { record: oneRecord, fromStableId, instanceStableId } = noTermFoundPlannedList[abstentionIndex];
		const resolution = oneRecord.resolution === undefined || oneRecord.resolution === null ? RESOLUTION_BY_PRODUCER_KIND[exportProducerKind] : oneRecord.resolution;
		const justification = oneRecord.mappingMethod === undefined || oneRecord.mappingMethod === null ? METHOD_BY_RESOLUTION[resolution] : oneRecord.mappingMethod;
		const justificationRefusal = sssomJustificationRefusal(justification);
		if (justificationRefusal) {
			return { error: refusalTextFor(`abstention row for ${fromStableId}: ${justificationRefusal}`, 'Profile §4.2; a card-less record of a layer producer names its own method') };
		}
		const declaredSubjectPrefix = subjectCuriePrefixList.find((onePrefix) => fromStableId.indexOf(`${onePrefix}:`) === 0);
		if (declaredSubjectPrefix === undefined) {
			return { error: refusalTextFor(`abstention subject '${fromStableId}' does not begin with the declared subjectCuriePrefix`, 'subject_id is the forged stableId verbatim (RULING BR2)') };
		}
		const recordIdentity = recordIdFor({ record: { ...oneRecord, objectStableId: NO_TERM_FOUND_OBJECT_ID }, instanceStableId, predicateCurie: NO_TERM_FOUND_PREDICATE_ID });
		if (recordIdentity.error) {
			return { error: refusalTextFor(`record_id for the abstention of ${fromStableId}: ${recordIdentity.error}`, 'every row carries record_id, all-or-none (SSSOM 1.1)') };
		}
		const isJudged = resolution === 'judged' && oneRecord.judge !== undefined;
		rowList.push({
			[RECORD_ID_COLUMN]: recordIdentity.assertionId,
			['subject_id']: fromStableId,
			predicate_id: NO_TERM_FOUND_PREDICATE_ID,
			object_id: NO_TERM_FOUND_OBJECT_ID,
			mapping_justification: justification,
			object_label: '',
			confidence: '',
			subject_source: subjectSourceIri,
			subject_source_version: setLevelSlots.subjectSourceVersion,
			object_source: objectSourceIri,
			object_source_version: setLevelSlots.objectSourceVersion,
			subject_match_field: setLevelSlots.subjectMatchField,
			object_match_field: setLevelSlots.objectMatchField,
			mapping_tool: isJudged ? oneRecord.judge.judgeModel : '',
			mapping_tool_version: isJudged ? oneRecord.judge.rendererVersion : '',
			predicate_asserted_by: '',
			source_label: oneRecord.sourceLabel === null || oneRecord.sourceLabel === undefined ? '' : oneRecord.sourceLabel,
			[JUDGED_SUBJECT_COLUMN]: oneRecord.subjectStableId,
			mapping_cardinality: NO_TERM_FOUND_CARDINALITY,
			comment: oneRecord.abstained === true ? 'abstained: the producer judged that no offered card answers this subject' : `no card: ${oneRecord.classification === undefined ? 'unclassified' : oneRecord.classification}${oneRecord.reason === undefined || oneRecord.reason === null ? '' : ` (${oneRecord.reason})`}`,
		});
	}
	// ⟪ML1-a⟫ the exporter's own all-or-none check: every row has a record_id, and no two rows share one
	const recordIdList = rowList.map((oneRow) => oneRow[RECORD_ID_COLUMN]);
	if (recordIdList.some((oneRecordId) => !isNonEmptyString(oneRecordId)) || new Set(recordIdList).size !== recordIdList.length) {
		return { error: refusalTextFor(`record_id is not on every row or not unique (${recordIdList.length} rows, ${new Set(recordIdList).size} distinct)`, 'SSSOM 1.1: record_id is all-or-none within a set and unique') };
	}
	return { rowList, noTermFoundPlannedList, subjectSet, judgedSubjectSet, isFannedOut, conditionalColumnList };
};

const toSssomTsv = ({ decisionBlock, decisionBlockHash, cardByStableId, curieMap, setLevelSlots, outputPath } = {}, callback) => {
	const refuseWith = (what, where) => callback(refuse.byName({ moduleName, what, where }).message);
	if (!decisionBlock || !decisionBlock.header || !Array.isArray(decisionBlock.decisionRecordList)) {
		refuseWith('decisionBlock is not a parsed block', 'toSssomTsv({ decisionBlock, decisionBlockHash, cardByStableId, curieMap, setLevelSlots, outputPath })');
		return;
	}
	if (!isNonEmptyString(outputPath)) {
		refuseWith('outputPath is required', 'the TSV lands beside the block in the run output dir; there is no default path');
		return;
	}
	if (!isPlainObject(curieMap) || !isPlainObject(setLevelSlots) || !isPlainObject(cardByStableId)) {
		refuseWith('curieMap, setLevelSlots and cardByStableId must be objects', 'declare every non-built-in prefix and the set-level slots');
		return;
	}
	// SET-LEVEL SLOTS ARE CONDITIONAL BY producerKind (RULING §11.7 (c)(d), as amended 2026-08-17). An AUTHORED
	// set names its mapping_provider — who asserted these mappings — and the export refuses until that URL has
	// been verified to resolve. An INFERRED set has no provider at all (nobody asserted them) and names its
	// mapping_tool instead: the PRODUCER at set level. subject_match_field is OMITTED for an inferred set —
	// Profile §4.5 never defines it for derived, and a derived subject matched on no field, it matched on
	// meaning. Row-level mapping_tool remains the JUDGE for both producers and OVERRIDES the set-level value,
	// which is legal SSSOM and is exactly the distinction wanted: the set says what produced the mappings, the
	// row says what decided this one.
	const exportProducerKind = decisionBlock.header.producerKind;
	const setSlotDisposition = SSSOM_SET_SLOT_DISPOSITION_BY_PRODUCER_KIND[exportProducerKind];
	if (setSlotDisposition === undefined) {
		refuseWith(`the block's producerKind '${exportProducerKind}' names no SSSOM set-slot disposition`, `every producerKind declares which set-level slots it carries (${Object.keys(SSSOM_SET_SLOT_DISPOSITION_BY_PRODUCER_KIND).join(', ')})`);
		return;
	}
	const provider = setLevelSlots.mappingProvider;
	if (setSlotDisposition.mappingProvider === 'required') {
		if (!isPlainObject(provider) || !isNonEmptyString(provider.url)) {
			refuseWith('setLevelSlots.mappingProvider.url is absent', 'mapping_provider is a set-level slot (BR-041)');
			return;
		}
		if (provider.verifiedBy === null || provider.verifiedBy === undefined) {
			refuseWith(`mappingProvider ${provider.url} is not recorded as verified-to-resolve (verifiedBy null)`, 'the builder verifies the URL and records { sessionName, date, note }; the export refuses until then — never a placeholder (RULING P7)');
			return;
		}
	} else if (provider !== undefined && provider !== null) {
		refuseWith(`an '${exportProducerKind}' mapping set carries a mappingProvider (${JSON.stringify(provider)})`, 'nobody AUTHORED an inferred mapping; mapping_provider is ABSENT and mapping_tool names the producer (RULING §11.7 (c))');
		return;
	}
	if (setSlotDisposition.mappingTool === 'required' && !isNonEmptyString(setLevelSlots.mappingTool)) {
		refuseWith(`an '${exportProducerKind}' mapping set needs setLevelSlots.mappingTool`, 'the tool that produced the mappings, named once at set level (RULING §11.7 (c)); the per-row mapping_tool is the JUDGE and overrides it');
		return;
	}
	if (setLevelSlots.mappingDate !== undefined && setLevelSlots.mappingDate !== null) {
		refuseWith('a mapping_date was supplied but no source column supplies one in v1', 'mapping_date is DATA from the source only, never minted (BR-053, Profile §4.6)');
		return;
	}
	const requiredSlotList = ['subjectSource', 'subjectSourceVersion', 'objectSource', 'objectSourceVersion', 'objectMatchField', 'subjectCuriePrefix'].concat(setSlotDisposition.subjectMatchField === 'required' ? ['subjectMatchField'] : []);
	if (setSlotDisposition.subjectMatchField !== 'required' && isNonEmptyString(setLevelSlots.subjectMatchField)) {
		refuseWith(`an '${exportProducerKind}' mapping set carries subject_match_field '${setLevelSlots.subjectMatchField}'`, 'a derived subject matched on MEANING, not on a field; Profile §4.5 does not define the slot for it, so it is OMITTED (RULING §11.7 (d))');
		return;
	}
	const missingSlot = requiredSlotList.find((oneName) => !isNonEmptyString(setLevelSlots[oneName]));
	if (missingSlot !== undefined) {
		refuseWith(`setLevelSlots.${missingSlot} is absent`, 'every propagatable slot is stated once at set level');
		return;
	}
	const declaredPrefixSet = new Set(Object.keys(curieMap));
	const prefixRefusal = (curie, slotName) => {
		const prefix = prefixOf(curie);
		if (prefix === null) {
			return `${slotName} '${curie}' is not a CURIE`;
		}
		return BUILT_IN_PREFIX_LIST.indexOf(prefix) === -1 && !declaredPrefixSet.has(prefix) ? `${slotName} prefix '${prefix}' is not declared in curie_map (${Array.from(declaredPrefixSet).join(', ')})` : '';
	};
	// ⟪ctdlHub P6⟫ a standard whose subjects carry several CURIE prefixes (CTDL: financialAid:, support:, …) declares the others in
	// additionalSubjectCuriePrefixList; each is a subject prefix like the first, declared in curie_map like the first
	const subjectCuriePrefixList = [setLevelSlots.subjectCuriePrefix].concat(setLevelSlots.additionalSubjectCuriePrefixList === undefined ? [] : setLevelSlots.additionalSubjectCuriePrefixList);
	const undeclaredSubjectPrefix = subjectCuriePrefixList.find((onePrefix) => !declaredPrefixSet.has(onePrefix));
	const subjectPrefixRefusal = undeclaredSubjectPrefix === undefined ? '' : `subjectCuriePrefix '${undeclaredSubjectPrefix}' is not declared in curie_map`;
	if (subjectPrefixRefusal) {
		refuseWith(subjectPrefixRefusal, 'curie_map declares every non-built-in prefix (Profile §4.6)');
		return;
	}
	const matchFieldPrefixList = (setSlotDisposition.subjectMatchField === 'required' ? String(setLevelSlots.subjectMatchField).split('|') : []).concat(String(setLevelSlots.objectMatchField).split('|'));
	const undeclaredMatchField = matchFieldPrefixList.map((oneField) => prefixRefusal(oneField, 'match_field')).find((oneReason) => oneReason !== '');
	if (undeclaredMatchField !== undefined) {
		refuseWith(undeclaredMatchField, 'subject_match_field / object_match_field prefixes are declared in curie_map');
		return;
	}
	// (iv) the SOURCE slots are the curie_map EXPANSION IRIs — subject: the subject prefix; object: the hub prefix the
	// objectMatchField names — derived, never literal; (ii) the set id is a URI over the block hash; a URN scheme used by any
	// expansion is declared in the effective curie map (identity expansion) so a CURIE-shaped 'urn:…' resolves
	const objectPrefix = prefixOf(String(setLevelSlots.objectMatchField).split('|')[0]);
	const subjectSourceIri = curieMap[setLevelSlots.subjectCuriePrefix];
	const objectSourceIri = objectPrefix === null ? undefined : curieMap[objectPrefix];
	if (!isNonEmptyString(subjectSourceIri) || !isNonEmptyString(objectSourceIri)) {
		refuseWith(`subject_source / object_source derive from curie_map[${setLevelSlots.subjectCuriePrefix}] / curie_map[${objectPrefix}] and one is absent`, 'the source slots are the declared expansion IRIs, never literals (RULING B3 checkpoint 2 (iv))');
		return;
	}
	const mappingSetId = `${MAPPING_SET_ID_URN_BASE}${decisionBlockHash}`;
	const usesUrnScheme = Object.keys(curieMap).some((onePrefix) => /^urn:/i.test(String(curieMap[onePrefix]))) || /^urn:/i.test(mappingSetId);
	const effectiveCurieMap = usesUrnScheme && curieMap[URN_SCHEME_PREFIX] === undefined ? { ...curieMap, [URN_SCHEME_PREFIX]: URN_SCHEME_EXPANSION } : curieMap;
	const blockRows = blockRowsFor({ decisionBlock, decisionBlockHash, cardByStableId, setLevelSlots, subjectCuriePrefixList, exportProducerKind, subjectSourceIri, objectSourceIri });
	if (blockRows.error) {
		callback(blockRows.error);
		return;
	}
	const { rowList, noTermFoundPlannedList, subjectSet, judgedSubjectSet, isFannedOut, conditionalColumnList } = blockRows;
	const standardColumnList = [RECORD_ID_COLUMN].concat(noTermFoundPlannedList.length ? NO_TERM_FOUND_COLUMN_LIST : []);
	const columnList = COLUMN_LIST.concat(conditionalColumnList, standardColumnList);
	const extensionSlotNameList = EXTENSION_SLOT_NAME_LIST.concat(conditionalColumnList);
	// ⟪B2 DEFECT #3 found by sssom-py on the first REAL export — RULING SABLE_RIVER 2026-08-16 (B3, "sssomExporter validator
	// conformance")⟫ the metadata header is YAML: (i) EVERY scalar is QUOTED (yamlScalar — a value ending in ':' or containing
	// ': ' broke the scanner: `EDUcoreHub: urn:educore:hub:CEDS:`); (ii) mapping_set_id is a URI (urn:educore:decisionBlock:<id>),
	// never a bare hash; (iii) every NON-STANDARD slot / column is DECLARED under extension_definitions (the data kept, declared
	// honestly); (iv) subject_source / object_source are the curie_map EXPANSION IRIs of the subject prefix and the hub prefix —
	// DERIVED from the declaration's curie map, never literals — and, because a URN is CURIE-shaped ('urn:…'), the URN scheme is
	// itself declared in curie_map (`urn: "urn:"`, an identity expansion) so a strict validator resolves it. Measured with
	// sssom-py 0.4.21: `sssom validate` exits 0 on this shape; the framework's PROXY (parseSssomTsv) had accepted the old shape.
	const declaredAwareExtensionSlotNameList = setLevelSlots.declaredPredicateProvenance === undefined ? extensionSlotNameList : extensionSlotNameList.concat([DECLARED_PREDICATE_SLOT_NAME]);
	const extensionDefinitionList = declaredAwareExtensionSlotNameList.map((oneSlot) => ({ slot_name: oneSlot, property: `${EXTENSION_PROPERTY_BASE}${oneSlot}`, type_hint: 'xsd:string' }));
	const headerLineList = [
		'#curie_map:',
		...Object.keys(effectiveCurieMap)
			.sort()
			.map((onePrefix) => `#  ${onePrefix}: ${yamlScalar(effectiveCurieMap[onePrefix])}`),
		// the provider lines appear ONLY for a producer whose row requires a provider; an inferred set names its
		// mapping_tool in their place. Spread-in rather than emitted-empty: an omitted SSSOM slot is omitted,
		// never present-and-blank (RULING §11.7 (c), amended 2026-08-17).
		...(setSlotDisposition.mappingProvider === 'required'
			? [
					`#mapping_provider: ${yamlScalar(provider.url)}`,
					`#mapping_provider_verified_by: ${yamlScalar(`${provider.verifiedBy.sessionName} ${provider.verifiedBy.date} — ${provider.verifiedBy.note}`)}`,
				]
			: []),
		...(setSlotDisposition.mappingTool === 'required' ? [`#mapping_tool: ${yamlScalar(setLevelSlots.mappingTool)}`] : []),
		`#mapping_set_id: ${yamlScalar(mappingSetId)}`,
		'#extension_definitions:',
		...extensionDefinitionList.reduce((soFar, oneDefinition) => soFar.concat([`#  - slot_name: ${yamlScalar(oneDefinition.slot_name)}`, `#    property: ${yamlScalar(oneDefinition.property)}`, `#    type_hint: ${yamlScalar(oneDefinition.type_hint)}`]), []),
		`#subject_source: ${yamlScalar(subjectSourceIri)}`,
		`#subject_source_version: ${yamlScalar(setLevelSlots.subjectSourceVersion)}`,
		`#object_source: ${yamlScalar(objectSourceIri)}`,
		`#object_source_version: ${yamlScalar(setLevelSlots.objectSourceVersion)}`,
		// ⟪G-1, adversarial review D4 2026-08-17⟫ CONDITIONAL on the disposition, exactly as mapping_tool above
		// is. The table already said `subjectMatchField: 'omitted'` for inferred, and the VALIDATION at the top of
		// this function already refused a value it should not carry — but this EMISSION consulted nothing, so
		// RULING §11.7(d)'s "OMITTED for derived" wrote the literal string "undefined" into the header and the
		// shipped file failed `sssom validate`. The data was right and one line did not read it.
		...(setSlotDisposition.subjectMatchField === 'required' ? [`#subject_match_field: ${yamlScalar(setLevelSlots.subjectMatchField)}`] : []),
		`#object_match_field: ${yamlScalar(setLevelSlots.objectMatchField)}`,
		// ⟪ML1-a⟫ the lowest version that defines every slot used: 1.1 when a 1.1 column is written, else no line (1.0 by default)
		...(columnList.some((oneColumn) => ONE_ONE_SLOT_COLUMN_LIST.indexOf(oneColumn) !== -1) ? [`#sssom_version: ${yamlScalar(SSSOM_VERSION_FOR_ONE_ONE_SLOTS)}`] : []),
	];
	if (isNonEmptyString(setLevelSlots.authorId)) {
		headerLineList.push(`#author_id: ${yamlScalar(setLevelSlots.authorId)}`);
	}
	if (isNonEmptyString(setLevelSlots.creatorId)) {
		headerLineList.push(`#creator_id: ${yamlScalar(setLevelSlots.creatorId)}`);
	}
	if (setLevelSlots.labelTableProvenance !== undefined) {
		headerLineList.push(`#label_table: ${yamlScalar(JSON.stringify(setLevelSlots.labelTableProvenance))}`);
	}
	if (setLevelSlots.channelAssertionProvenance !== undefined) {
		headerLineList.push(`#channel_assertion: ${yamlScalar(JSON.stringify(setLevelSlots.channelAssertionProvenance))}`);
	}
	// ⟪ctdlHub P6⟫ a declared bridge's predicate provenance (the admitted predicate list and its citation); its slot is declared
	// under extension_definitions only in such an export, so every other export is byte-unchanged
	if (setLevelSlots.declaredPredicateProvenance !== undefined) {
		headerLineList.push(`#declared_predicate: ${yamlScalar(JSON.stringify(setLevelSlots.declaredPredicateProvenance))}`);
	}
	// ⟪ML1⟫ the census counts MAPPED rows, as it always has; the abstention rows are reported as noTermFoundRowCount in the run report
	const subjectCensus = { subjectCount: subjectSet.size, rowCount: rowList.length - noTermFoundPlannedList.length, note: 'rows are per (subject stableId, predicate, object); several source subjects sharing one leaf yield ONE row' };
	headerLineList.push(`#subject_census: ${yamlScalar(JSON.stringify(isFannedOut ? { ...subjectCensus, judgedSubjectCount: judgedSubjectSet.size } : subjectCensus))}`);
	const text = `${headerLineList.join('\n')}\n${columnList.join('\t')}\n${rowList.map((oneRow) => columnList.map((oneColumn) => tsvCell(oneRow[oneColumn])).join('\t')).join('\n')}${rowList.length ? '\n' : ''}`;
	fs.mkdirSync(path.dirname(outputPath), { recursive: true });
	fs.writeFile(outputPath, text, 'utf8', (writeError) => {
		if (writeError) {
			callback(`${moduleName}: writing ${outputPath}: ${writeError.message}`);
			return;
		}
		callback('', { outputPath, rowCount: rowList.length, noTermFoundRowCount: noTermFoundPlannedList.length, subjectCount: subjectSet.size, ...(isFannedOut ? { judgedSubjectCount: judgedSubjectSet.size } : {}), setLevelSlots });
	});
};

// parseSssomTsv(text) → { headerLineList, columnList, rowList } | { error } — the framework's own PROXY validator (BG-P7 a)
const parseSssomTsv = (text) => {
	if (typeof text !== 'string' || text.length === 0) {
		return { error: 'empty text' };
	}
	const lineList = text.split('\n');
	const headerLineList = lineList.filter((oneLine) => oneLine.startsWith('#'));
	const bodyLineList = lineList.filter((oneLine) => !oneLine.startsWith('#') && oneLine.length > 0);
	if (bodyLineList.length === 0) {
		return { error: 'no column header line' };
	}
	// the PROXY's YAML-header checks (RULING B3 cp2, sssom-py conformance): every `key: value` scalar in the metadata block is a
	// QUOTED (JSON-string) scalar — an unquoted value ending in ':' or containing ': ' is a YAML scanner error a real validator
	// refuses; and mapping_set_id is a URI (a scheme + ':'), never a bare hash
	const scalarLineList = headerLineList.filter((oneLine) => /^#\s*(- )?[A-Za-z_][A-Za-z0-9_]*: .+$/.test(oneLine));
	const unquotedLine = scalarLineList.find((oneLine) => {
		const value = oneLine.replace(/^#\s*(- )?[A-Za-z_][A-Za-z0-9_]*: /, '');
		let parsed;
		let fault = false;
		try {
			parsed = JSON.parse(value);
		} catch (parseError) {
			fault = true;
		}
		return fault || typeof parsed !== 'string';
	});
	if (unquotedLine !== undefined) {
		return { error: `metadata scalar is not a quoted YAML scalar: ${unquotedLine.slice(0, 120)}` };
	}
	const mappingSetIdLine = headerLineList.find((oneLine) => oneLine.startsWith('#mapping_set_id: '));
	if (mappingSetIdLine === undefined) {
		return { error: 'no #mapping_set_id line' };
	}
	const mappingSetIdValue = JSON.parse(mappingSetIdLine.replace('#mapping_set_id: ', ''));
	if (!/^[A-Za-z][A-Za-z0-9+.-]*:.+/.test(mappingSetIdValue) || /^[0-9a-f]{64}$/.test(mappingSetIdValue)) {
		return { error: `mapping_set_id '${mappingSetIdValue}' is not a URI (a scheme is required; a bare hash is not an id)` };
	}
	const columnList = bodyLineList[0].split('\t');
	const missingColumn = ['subject_id', 'predicate_id', 'object_id', 'mapping_justification'].find((oneName) => columnList.indexOf(oneName) === -1);
	if (missingColumn !== undefined) {
		return { error: `mandatory column '${missingColumn}' is absent` };
	}
	const rowList = bodyLineList.slice(1).map((oneLine) => {
		const cellList = oneLine.split('\t');
		return columnList.reduce((soFar, oneColumn, columnIndex) => ({ ...soFar, [oneColumn]: cellList[columnIndex] === undefined ? '' : cellList[columnIndex] }), {});
	});
	const badWidth = bodyLineList.slice(1).find((oneLine) => oneLine.split('\t').length !== columnList.length);
	if (badWidth !== undefined) {
		return { error: `a row has ${badWidth.split('\t').length} cells; the header has ${columnList.length}` };
	}
	return { headerLineList, columnList, rowList, headerScalarOf: (name) => { const line = headerLineList.find((oneLine) => oneLine.startsWith(`#${name}: `)); return line === undefined ? undefined : JSON.parse(line.replace(`#${name}: `, '')); } };
};

// ⟪odite DR, gate 5 2026-12-01; TQ Q23⟫ writeSssomAbsence — a CITATION block carries no SSSOM: it makes no mapping claim (it says only that
// one element points at another standard's exact node), and SSSOM is a mapping format whose object is a hub card (the MUST in toSssomTsv
// stands for every hub pairing). The absence is DECLARED, never a missing file: <blockHash>.noSssom.json beside where the .sssom.tsv would be,
// naming the block, the pair, the pairing kind and the reason, so a reader listing a pair's SSSOM files sees this block named as having none.
const SSSOM_ABSENCE_REASON_BY_PAIRING_KIND = Object.freeze({
	citation: 'a citation makes no mapping claim (TQ Q23): it states only that one element points at another standard\'s exact forged node; SSSOM carries mappings',
});
const writeSssomAbsence = ({ decisionBlockHash, pairKey, pairingKind, outputDirPath } = {}, callback) => {
	const reason = SSSOM_ABSENCE_REASON_BY_PAIRING_KIND[pairingKind];
	if (reason === undefined || typeof decisionBlockHash !== 'string' || typeof outputDirPath !== 'string') {
		callback(refuse.byName({ moduleName, what: `no declared SSSOM absence for pairingKind ${JSON.stringify(pairingKind)} (block ${decisionBlockHash})`, where: `a block without SSSOM must be one of ${Object.keys(SSSOM_ABSENCE_REASON_BY_PAIRING_KIND).join(', ')}; every hub pairing exports SSSOM` }).message);
		return;
	}
	const outputPath = path.join(outputDirPath, `${decisionBlockHash}.noSssom.json`);
	fs.mkdirSync(outputDirPath, { recursive: true });
	fs.writeFile(outputPath, `${JSON.stringify({ decisionBlockHash, pairKey, pairingKind, sssom: null, reason }, null, '\t')}\n`, (writeError) => callback(writeError ? `${moduleName}: writing ${outputPath}: ${writeError.message}` : '', { outputPath, reason }));
};

module.exports = { toSssomTsv, writeSssomAbsence, SSSOM_ABSENCE_REASON_BY_PAIRING_KIND, blockRowsFor, parseSssomTsv, COLUMN_LIST, RECORD_ID_COLUMN, NO_TERM_FOUND_OBJECT_ID, NO_TERM_FOUND_PREDICATE_ID, ONE_ONE_SLOT_COLUMN_LIST, SSSOM_SET_SLOT_DISPOSITION_BY_PRODUCER_KIND, JUDGED_SUBJECT_COLUMN, BUILT_IN_PREFIX_LIST, EXTENSION_SLOT_NAME_LIST, EXTENSION_PROPERTY_BASE, MAPPING_SET_ID_URN_BASE, URN_SCHEME_PREFIX, yamlScalar, moduleName };
