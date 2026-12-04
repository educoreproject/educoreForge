'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// graphSeamRules.js — the PURE rules of the two bolt-facing seams, shared by graphReader.js, graphWriter.js
// AND graphDouble.js so the double proves the SAME rules the bolt files enforce (SPEC-bridgeFramework-v1.md
// §4.2 sourceReader, §5.2 step 1, §5.7, §6; RULINGS P8, BF2, BF7, BF12, 12:05 #2, 12:20). Not in the SPEC
// §14.1 file list by name — a named DEVLOG deviation: the rules exist ONCE, the I/O twice (bolt) + once (double).
//
//   readerConstructionRefusal / writerConstructionRefusal   the factory argument refusals
//   shapeHubCardList({ rawRecordList, referenceTier })       ONE flatten of a card: list slots RE-WIDENED
//                                                            (qualifierKeys / qualifierNames scalar → [scalar]),
//                                                            embedding present-or-refused (BR-123)
//   withoutEmbedding(record)                                 subject nodes never carry the vector
//   blindedRecordFor({ record, blindingDeclaration })        forEvidence(): every declared name REMOVED
//   blindedEdgeFor / walkEdgeFor                             the same two rules over an EDGE's properties (BR6)
//   walkRecordFor({ record, blindingDeclaration, channelPropertyList })  forWalk(): declared channel properties
//                                                            readable, any OTHER blinded name REFUSED on read
//   textSearchVocabularyFor()                                the text role, its edge type, its vector property and the
//                                                            slot edge types, read from lib/vocabulary or refused (B3b)
//   checkedPropertyNameList / shapeEmbedTextVectorRowList    readEmbedTextVectors' closed record, a propertyNameList that
//                                                            is not a non-empty list refused (R-BR-1a; W-A-1)
//   shapeCardBaseEdgeRowList                                 readCardBaseEdges' closed record, DOMAIN/PROPERTY required,
//                                                            RANGE optional per card (CARD_BASE_SLOT_DISPOSITION, R-BR-13)
//   closedView / closedReader / closedWriter                 Proxies asserting the CLOSED member sets (BG-CONTAIN)
//   mappingEdgeRefusal({...})                                the §6 write-seam refusals incl. the MAPPING_PROPERTIES
//                                                            closed-set check (NEW enforcement, RULING BF12) and the
//                                                            mappingKind / mappingSource / mappingConfidence rules
//                                                            (lane P, 2026-10-04; provenanceTier retired from these edges)

const path = require('path');
const vocabularyLib = require(path.join(__dirname, '..', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', 'forge-framework', 'refuse'));
const { TUPLE_LIST_FIELD_LIST, PRODUCER_KIND_BY_MATCH_BASIS, SOURCE_ACQUISITION_REGISTRY } = require('./bridgePluginContract');
// ⟪ctdlHub P6⟫ the card tier a match edge of a basis may reach, read off its acquisition row (term for declared identity)
// ⟪hubGeneration phase 0⟫ the bases that write DECLARED_CORRESPONDENCE to a base node, read off the registry (never a list of literals)
const DECLARED_CORRESPONDENCE_EDGE_SHAPE_KIND = 'declaredCorrespondenceToBaseNode';
const declaredCorrespondenceMatchBasisList = () => Object.keys(SOURCE_ACQUISITION_REGISTRY).filter((oneBasis) => SOURCE_ACQUISITION_REGISTRY[oneBasis].edgeShapeKind === DECLARED_CORRESPONDENCE_EDGE_SHAPE_KIND).sort();
const objectReferenceTierFor = (matchBasis) => (SOURCE_ACQUISITION_REGISTRY[matchBasis] === undefined ? undefined : SOURCE_ACQUISITION_REGISTRY[matchBasis].objectReferenceTier);

const { JUDGE_PROVIDER_ROW_LIST, FIXED_MAPPING_CONFIDENCE_BY_PROVIDER_NAME } = require(path.join(__dirname, '..', '..', 'apps', 'graph-builder', 'apps', 'bridge-maker', 'lib', 'judgeProviderRegistry'));

const { SKOS_EDGE_TYPES, SKOS_PREDICATES, MAPPING_PROPERTIES, MAPPING_PROPERTY_NAME_LIST, MAPPING_PROPERTY_REPLACEMENT_BY_RETIRED_NAME, JUDGE_IDENTITY_PATTERN, JUDGE_SUMMARY_EDGE_PROPERTY_LIST, SSSOM_JUSTIFICATIONS, sssomJustificationRefusal, MAPPING_KIND_LIST, MAPPING_KIND_BY_RESOLUTION, MAPPING_KIND_BY_MAPPING_SOURCE_FAMILY, MAPPING_SOURCE_FAMILY, MAPPING_SOURCE_SEPARATOR, mappingSourceRefusal, mappingSourceFamilyOf, composeMappingSource } = vocabularyLib;
// the names a 'bridge-<name>' mappingSource may carry: every registered judge provider, enabled or not (a frozen block can
// hold a verdict from a provider since disabled); read from the registry, never restated
const JUDGE_PROVIDER_NAME_LIST = Object.freeze(JUDGE_PROVIDER_ROW_LIST.map((oneRow) => oneRow.name));
// the registry each mappingSource family's NAME is checked against. A family without a row (crosswalk, standard) names a
// bridge plugin, which the plugin contract has already validated by the time an edge is written.
// RETIRED_MAPPING_PROPERTY_REASON_BY_NAME — a property a mapping edge once carried and must not carry now, with the reason
// the refusal gives. provenanceTier: retired by lane P (2026-10-04; TQ, reversing ruling A1); structural and other
// non-mapping edges keep it.
// ⟪campaign P3, W-B-1 / W-B-2⟫ the four names the 2026-10-06 renames retired are DERIVED from
// vocabulary.MAPPING_PROPERTY_REPLACEMENT_BY_RETIRED_NAME, each refused naming its replacement.
const RETIRED_REASON_SENTENCE_BY_NAME = Object.freeze({
	mappingJustification: 'the value is a SEMAPV METHOD term, never a reason',
	mappingTool: "the edge carries the JUDGE'S IDENTITY; the plugin's declared mappingTool {name, version} reaches only the SSSOM set header",
	mappingToolVersion: "the value is the evidence RENDERER's version",
	confidence: 'it duplicated mappingConfidence on 12,681 of 12,681 edges; mappingConfidence is the one judged-edge confidence (a band of the judge\'s category, SchemaView confidenceBand)',
});
const RETIRED_MAPPING_PROPERTY_REASON_BY_NAME = Object.freeze({
	provenanceTier: 'provenanceTier is RETIRED from mapping edges (2026-10-04): mappingKind carries the kind (inferred / authored), mappingSource who made it (bridge-debug for the debug judge), mappingConfidence how sure. A second field saying the same thing in other words is how the DME came to call judgments authored.',
	...Object.keys(MAPPING_PROPERTY_REPLACEMENT_BY_RETIRED_NAME).reduce(
		(soFar, oneRetiredName) => ({ ...soFar, [oneRetiredName]: `${oneRetiredName} is RETIRED from mapping edges (2026-10-06, campaign P3): ${RETIRED_REASON_SENTENCE_BY_NAME[oneRetiredName]}; the property is ${MAPPING_PROPERTY_REPLACEMENT_BY_RETIRED_NAME[oneRetiredName]}` }),
		{},
	),
});
const REGISTERED_SOURCE_NAME_LIST_BY_FAMILY = Object.freeze({ [MAPPING_SOURCE_FAMILY.BRIDGE]: JUDGE_PROVIDER_NAME_LIST });
// the fixed mappingConfidence a whole mappingSource is held to ('bridge-debug' → 0), composed from the registry's row
const FIXED_MAPPING_CONFIDENCE_BY_MAPPING_SOURCE = Object.freeze(
	Object.keys(FIXED_MAPPING_CONFIDENCE_BY_PROVIDER_NAME).reduce((soFar, oneProviderName) => ({ ...soFar, [composeMappingSource({ family: MAPPING_SOURCE_FAMILY.BRIDGE, sourceName: oneProviderName })]: FIXED_MAPPING_CONFIDENCE_BY_PROVIDER_NAME[oneProviderName] }), {}),
);

const HUB_REFERENCE_LABEL = 'HubReference';
// ⟪ctdlHub P5⟫ the hub LAYER: a hub's cards and its definition. A hub's nodes carry _source = hubName, which is also the hub
// standard's own _source, so a reader scoped by _source alone would take them for the standard's nodes. They are never a
// bridge subject, a walk node or an endpoint of an among-source edge (so a hub standard can also be a bridge source).
const HUB_DEFINITION_LABEL = 'HubDefinition';
const HUB_LAYER_LABEL_LIST = Object.freeze([HUB_REFERENCE_LABEL, HUB_DEFINITION_LABEL]);
const CARD_LIST_SLOT_LIST = Object.freeze(TUPLE_LIST_FIELD_LIST.concat(['qualifierNames']));
const CARD_REQUIRED_PROPERTY_LIST = Object.freeze(['stableId', 'canonicalKey', 'referenceTier', 'hubName', 'hubVersion', 'name']);
// ⟪ctdlHub P6⟫ readHubTermCards (declared identity's pool: the target hub's TERM cards) and readTargetStandardRecords (a declared
// bridge's pool: the target standard's BASE nodes and the edges among them that its rules walk)
const READER_MEMBER_LIST = Object.freeze(['readHubCards', 'readSubjectNodes', 'forWalk', 'forEvidence', 'forRetrieval', 'close', 'readHubTermCards', 'readTargetStandardRecords']);
// ⟪ctdlHub P6⟫ a TERM card carries no tuple (canonicalKey is absent by design); it is joined on termIri. No embedding is required:
// declared identity judges nothing, so a vectorless term card is a lawful candidate, and the vector is dropped like any card's
const TERM_CARD_REQUIRED_PROPERTY_LIST = Object.freeze(['stableId', 'termIri', 'referenceTier', 'hubName', 'hubVersion', 'name', 'uri']);
const TERM_REFERENCE_TIER = 'term';
const VIEW_MEMBER_LIST = Object.freeze(['readSourceNodes', 'readNodesByStableId', 'readEdgesAmongSource']);
// the RETRIEVAL view is PURPOSE-SCOPED and closed to exactly four reads (RULING §11.4): readHubVectors and
// readSubjectVectors return { stableId, embedding, embeddingModelVersion } and NOTHING else; the two text-node reads
// (SPEC-bridgeRevision-091426 §6, §13 R-BR-1, R-BR-1a, R-BR-9, R-BR-13) each return their OWN closed field list.
// It is a separate member set from VIEW_MEMBER_LIST precisely so the renderer's view and the vector view can never
// be the same object: the renderer cannot reach a vector, and retrieval cannot reach a text, a name or a definition.
const RETRIEVAL_VIEW_MEMBER_LIST = Object.freeze(['readHubVectors', 'readSubjectVectors', 'readEmbedTextVectors', 'readCardBaseEdges']);
const RETRIEVAL_RECORD_KEY_LIST = Object.freeze(['stableId', 'embedding', 'embeddingModelVersion']);
const EMBED_TEXT_VECTOR_FIELD_NAME_LIST = Object.freeze(['textStableId', 'vector', 'embeddingModelVersion', 'sourceStableId', 'sourceRole', 'propertyNameList']);
const CARD_BASE_EDGE_FIELD_NAME_LIST = Object.freeze(['cardStableId', 'edgeType', 'baseStableId', 'baseRole']);
// CARD_BASE_SLOT_DISPOSITION — the decomposition slots a card-to-base read returns, and which of them every card
// must carry (R-BR-9, R-BR-13). DOMAIN and PROPERTY are on every property-tier card; RANGE is on 1,692 of the
// pilot's 2,777 (measured 2026-09-15), so a card without one is ordinary. VALUE and QUALIFIER are hub slots no
// walk follows, so their edges are not returned.
const CARD_BASE_SLOT_DISPOSITION = Object.freeze({ DOMAIN: 'required', PROPERTY: 'required', RANGE: 'optional' });
// ⟪ctdlHub P6⟫ writeDeclaredCorrespondenceEdge: the door of a DECLARED bridge (DECLARED_CORRESPONDENCE to a base node), held by
// its own closed rule (declaredCorrespondenceEdgeRefusal) rather than widening writeMappingEdge's: a match edge and a declared
// correspondence never pass through one refusal set, so neither can drift into the other's shape
const WRITER_MEMBER_LIST = Object.freeze(['writeMappingEdge', 'close', 'writeDeclaredCorrespondenceEdge']);
const EDGE_TYPE_BY_PREDICATE = SKOS_EDGE_TYPES;
const PREDICATE_BY_EDGE_TYPE = Object.freeze(Object.keys(SKOS_EDGE_TYPES).reduce((soFar, onePredicate) => ({ ...soFar, [SKOS_EDGE_TYPES[onePredicate]]: onePredicate }), {}));
const JUDGED_ONLY_PROPERTY_LIST = Object.freeze([MAPPING_PROPERTIES.JUDGE_IDENTITY, MAPPING_PROPERTIES.RENDERER_VERSION, MAPPING_PROPERTIES.MAPPING_CONFIDENCE]);
// judged-only and OPTIONAL: the judge's own numbers (all or none, G7) and its recorded text (V1-C06); forbidden on a specified edge
const JUDGED_OPTIONAL_PROPERTY_LIST = Object.freeze(JUDGE_SUMMARY_EDGE_PROPERTY_LIST.concat([MAPPING_PROPERTIES.MAPPING_RATIONALE]));
// the range each judge-summary number must lie in (vocabulary JUDGE_SUMMARY_FIELD_LIST comments)
const JUDGE_SUMMARY_EDGE_RANGE_BY_NAME = Object.freeze({
	[MAPPING_PROPERTIES.JUDGE_PICK_CONFIDENCE]: Object.freeze([0, 1]),
	[MAPPING_PROPERTIES.JUDGE_TOP_PROBABILITY]: Object.freeze([0, 1]),
	[MAPPING_PROPERTIES.JUDGE_RUNNER_UP_MARGIN]: Object.freeze([-1, 1]),
});
const EVERY_EDGE_REQUIRED_PROPERTY_LIST = Object.freeze([
	MAPPING_PROPERTIES.PREDICATE,
	MAPPING_PROPERTIES.MAPPING_METHOD,
	MAPPING_PROPERTIES.MATCH_BASIS,
	MAPPING_PROPERTIES.RESOLUTION,
	MAPPING_PROPERTIES.OBJECT_MATCH_FIELD,
	MAPPING_PROPERTIES.SUBJECT_SOURCE,
	MAPPING_PROPERTIES.SUBJECT_VERSION,
	MAPPING_PROPERTIES.OBJECT_SOURCE,
	MAPPING_PROPERTIES.OBJECT_VERSION,
	MAPPING_PROPERTIES.PREDICATE_ASSERTED_BY,
	MAPPING_PROPERTIES.ATTESTATION_CHANNEL_LIST,
	MAPPING_PROPERTIES.DECISION_BLOCK_HASH,
	MAPPING_PROPERTIES.MAPPING_KIND,
	MAPPING_PROPERTIES.MAPPING_SOURCE,
]);

// EDGE_PROVIDER_DISPOSITION_BY_PRODUCER_KIND — mappingProvider is CONDITIONAL, by producerKind (RULING
// SABLE_RIVER 2026-08-17, amending §11.7 (c)). An AUTHORED mapping has a provider: a person or an institution
// asserted it, and naming them is the point. An INFERRED mapping has none — nobody asserted it; a machine
// proposed candidates by meaning and a judge chose. Putting the tool's URL in the provider slot would answer
// "who authored this?" with "nothing did", which is worse than silence, and would make the graph edge
// disagree with its own SSSOM row (where §11.7 (c) omits mapping_provider).
//
// This is the SAME idiom the seam already uses one field down: confidence / mappingTool / mappingToolVersion
// are required when `resolution` is judged and refused BY NAME when it is specified ("the key must be ABSENT,
// not null, not 1.0"). This adds a second discriminator beside that one; both are data, neither is a branch.
// producerKind is read off the edge's OWN matchBasis (1:1, PRODUCER_KIND_BY_MATCH_BASIS) rather than threaded
// in, so no caller changes and the edge is judged by what it actually carries.
// EXTENDED from a provider-only table to the full set of producer-conditional edge properties. subjectMatchField
// is the SAME fact as mappingProvider one field over: a match FIELD is the field the two sides were matched ON,
// and a derived mapping was matched on no field — it was matched on MEANING. RULING §11.7 (d) omits
// subject_match_field from the SSSOM row for exactly that reason, and the 2026-08-17 ruling on mappingProvider
// says in terms that the edge and the SSSOM row must then AGREE. Emitting it on the edge while omitting it from
// the export would recreate the disagreement that ruling exists to prevent.
// objectMatchField is NOT here: it stays required on every edge, because the exporter derives object_source from
// its CURIE prefix, and for a derived run it names the mechanism (EDUcoreHub:semanticSimilarity) rather than
// borrowing a key that was never consulted.
const EDGE_PROPERTY_DISPOSITION_BY_PRODUCER_KIND = Object.freeze({
	authored: Object.freeze({ mappingProvider: 'required', subjectMatchField: 'required' }),
	inferred: Object.freeze({ mappingProvider: 'forbidden', subjectMatchField: 'forbidden' }),
});
const PRODUCER_CONDITIONAL_EDGE_PROPERTY_NAME_LIST = Object.freeze(['mappingProvider', 'subjectMatchField']);

const isPlainObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0;

const readerConstructionRefusal = ({ inGraph, dependencyStandardNameList, sourceStandardName, blindingDeclaration, hubName } = {}) => {
	if (!isPlainObject(inGraph)) {
		return refuse.byName({ moduleName, what: 'graphReaderFactory: inGraph is absent', where: 'the materialized dependency GraphHandle; there is no default' });
	}
	if (!Array.isArray(dependencyStandardNameList) || dependencyStandardNameList.length === 0 || dependencyStandardNameList.some((oneName) => !isNonEmptyString(oneName))) {
		return refuse.byName({ moduleName, what: 'graphReaderFactory: dependencyStandardNameList must be a non-empty list of names', where: 'the reader is scoped at construction to the recipe\'s declared dependencies (BR-002, BR-093)' });
	}
	if (!isNonEmptyString(sourceStandardName)) {
		return refuse.byName({ moduleName, what: 'graphReaderFactory: sourceStandardName is required', where: 'the source scope is EXACT (BR-023); the hub is MEASURED from the cards (one hub per pairing)' });
	}
	if (!Array.isArray(blindingDeclaration) || blindingDeclaration.some((oneName) => !isNonEmptyString(oneName))) {
		return refuse.byName({ moduleName, what: 'graphReaderFactory: blindingDeclaration must be a list of property names ([] valid, absent refused)', where: 'the ONE flatten applies the blinding declaration at entry (BR-090, BR-091)' });
	}
	// ⟪ctdlHub P5⟫ a graph may hold several hubs; the reader reads ONE, named, and every card read is scoped to it
	if (!isNonEmptyString(hubName)) {
		return refuse.byName({ moduleName, what: 'graphReaderFactory: hubName is required', where: 'the target hub\'s name (its HubReference.hubName); a graph may hold several hubs and the reader reads exactly one' });
	}
	return null;
};

const writerConstructionRefusal = ({ inGraph, applyLabel, sourceStandardName } = {}) => {
	if (!isPlainObject(inGraph)) {
		return refuse.byName({ moduleName, what: 'graphWriterFactory: inGraph is absent', where: 'the materialized dependency GraphHandle; there is no default' });
	}
	if (!isNonEmptyString(applyLabel) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(applyLabel)) {
		return refuse.byName({ moduleName, what: `graphWriterFactory: applyLabel ${JSON.stringify(applyLabel)} is not a label`, where: 'the PAIR-SCOPED label the block declares (RULING BF2)' });
	}
	if (!isNonEmptyString(sourceStandardName)) {
		return refuse.byName({ moduleName, what: 'graphWriterFactory: sourceStandardName is required', where: 'a subject endpoint whose _source is not the pairing\'s source is refused (§6)' });
	}
	return null;
};

// listSlotRefusal — '' when every card list slot present is a LIST, else the reason, naming the slot. ⟪campaign P3, W-A-1
// bridge half (P2-deferred)⟫ This was reWidenListSlots, which re-widened a one-element PG-JSON array the old replay stored as
// a SCALAR. Since W-A-1 (campaign P2) replay keeps every declared list a list at any length (graph-contract
// LIST_VALUED_PROPERTY_NAME_LIST names qualifierKeys and qualifierNames), so a scalar here is no longer the loader's habit:
// it is a graph built before the contract, or a defect, and it is refused by name rather than silently repaired.
const listSlotRefusal = (properties) => {
	const scalarSlot = CARD_LIST_SLOT_LIST.find((oneSlot) => properties[oneSlot] !== undefined && properties[oneSlot] !== null && !Array.isArray(properties[oneSlot]));
	return scalarSlot === undefined ? '' : `card list slot '${scalarSlot}' is ${JSON.stringify(properties[scalarSlot])}, not a list — replay keeps a declared list a list at any length (graph-contract LIST_VALUED_PROPERTY_NAME_LIST); a scalar is a graph built before that contract`;
};

// shapeHubCardList — cards flattened (properties + stableId), a scalar list slot refused, embedding present-or-refused
const shapeHubCardList = ({ rawRecordList, referenceTier } = {}) => {
	const cardList = [];
	for (let recordIndex = 0; recordIndex < rawRecordList.length; recordIndex++) {
		const oneRecord = rawRecordList[recordIndex];
		const slotRefusal = listSlotRefusal(oneRecord.properties);
		if (slotRefusal) {
			return { error: refuse.byName({ moduleName, what: `hub card ${JSON.stringify(oneRecord.stableId)}: ${slotRefusal}`, where: 'the read boundary takes lists as stored (W-A-1); it no longer re-widens' }) };
		}
		const card = { ...oneRecord.properties, stableId: oneRecord.stableId };
		const missing = CARD_REQUIRED_PROPERTY_LIST.find((oneName) => card[oneName] === undefined || card[oneName] === null || card[oneName] === '');
		if (missing !== undefined) {
			return { error: refuse.byName({ moduleName, what: `hub card ${JSON.stringify(oneRecord.stableId)} lacks '${missing}'`, where: 'every HubReference card carries the tuple fields, stableId, hubName, hubVersion, name' }) };
		}
		if (card.referenceTier !== referenceTier) {
			return { error: refuse.byName({ moduleName, what: `hub card ${card.stableId} is tier '${card.referenceTier}' in a '${referenceTier}' read`, where: 'value-tier cards are not read in v1 (BR-080)' }) };
		}
		if (!Array.isArray(card.embedding) && !(typeof card.embedding === 'string' && card.embedding.length > 0)) {
			return { error: refuse.byName({ moduleName, what: `hub card ${card.stableId} (${card.canonicalKey}) carries no embedding`, where: 'a vectorless candidate is refused; the framework never re-embeds (BR-123)' }) };
		}
		// The vector is CHECKED here and then DROPPED from the card object on EVERY path (RULING §11.4). The
		// present-or-refused contract (BR-123) is unchanged — what changes is that no consumer downstream of this
		// point can carry a vector, or the ~320-character embedText, into a prompt by accident. Retrieval reads
		// vectors through the purpose-scoped forRetrieval() view instead, which returns nothing else.
		// This is a CARD SHAPE change and NOT a rendered-text change: evidenceRenderer never printed either name,
		// so the crosswalk variant's prompts stay byte-identical and its judgment cache keeps hitting (§11.8).
		delete card.embedding;
		delete card.embedText;
		cardList.push(card);
	}
	return { cardList };
};

// shapeHubTermCardList — the term-card read boundary: every term card carries its identity fields, is tier 'term', and leaves
// the boundary without its vector or embedText (as shapeHubCardList drops them), so nothing downstream can carry either
const shapeHubTermCardList = ({ rawRecordList } = {}) => {
	const cardList = [];
	for (let recordIndex = 0; recordIndex < rawRecordList.length; recordIndex++) {
		const oneRecord = rawRecordList[recordIndex];
		const card = { ...oneRecord.properties, stableId: oneRecord.stableId };
		const missing = TERM_CARD_REQUIRED_PROPERTY_LIST.find((oneName) => card[oneName] === undefined || card[oneName] === null || card[oneName] === '');
		if (missing !== undefined) {
			return { error: refuse.byName({ moduleName, what: `term card ${JSON.stringify(oneRecord.stableId)} lacks '${missing}'`, where: `every term card carries ${TERM_CARD_REQUIRED_PROPERTY_LIST.join(', ')}` }) };
		}
		if (card.referenceTier !== TERM_REFERENCE_TIER) {
			return { error: refuse.byName({ moduleName, what: `term card ${card.stableId} is tier '${card.referenceTier}' in a '${TERM_REFERENCE_TIER}' read`, where: 'readHubTermCards reads the term tier only' }) };
		}
		delete card.embedding;
		delete card.embedText;
		cardList.push(card);
	}
	return { cardList };
};

const withoutEmbedding = (record) => {
	const properties = { ...record.properties };
	delete properties.embedding;
	return { stableId: record.stableId, labels: record.labels.slice(), properties };
};

// blindedRecordFor — forEvidence(): the declared names are REMOVED (a record carries none of them)
const blindedRecordFor = ({ record, blindingDeclaration }) => {
	const properties = { ...record.properties };
	blindingDeclaration.forEach((oneName) => {
		delete properties[oneName];
	});
	return { stableId: record.stableId, labels: record.labels.slice(), properties };
};

// allowListedPropertiesFor — the POSITIVE shaping (RULING §11.4). A deny-list can only exclude what somebody
// thought of; an allow-list excludes what nobody thought of, which is the only form that can honestly be
// called a bias audit. Given a property bag and the declared names for that side, it returns a bag carrying
// ONLY those names. A name that is allow-listed and ABSENT is simply absent — omitted, never rendered as ''
// and never defaulted (the Profile convention, ruled explicitly for the 3 cards lacking propertyDefinition).
//
// stableId is NOT a property here: it rides beside the bag as the record's identity so the framework can map a
// pick back to a card, and the RENDERER is what refuses to print it. Keeping identity out of the rendered bag
// is exactly why the allow-list can be complete without also being useless.
const allowListedPropertiesFor = ({ properties, allowNameList }) => {
	const shaped = {};
	for (let nameIndex = 0; nameIndex < allowNameList.length; nameIndex++) {
		const oneName = allowNameList[nameIndex];
		const oneValue = properties[oneName];
		if (oneValue !== undefined && oneValue !== null && oneValue !== '') {
			shaped[oneName] = oneValue;
		}
	}
	return shaped;
};

// allowListedRecordFor — forEvidence() under a declared renderingAllowList: the record keeps its stableId and
// labels (framework identity, never rendered) and carries ONLY the allow-listed properties.
const allowListedRecordFor = ({ record, allowNameList }) => ({
	stableId: record.stableId,
	labels: record.labels.slice(),
	properties: allowListedPropertiesFor({ properties: record.properties, allowNameList }),
});

// allowListRefusal — the declared list is checked against what the element ACTUALLY carries, at read time.
// An allow-listed name that exists on NO element of a non-empty population is a declaration that has quietly
// stopped describing its graph — the same failure the label table's census refuses (RULING P4) — and it is
// reported by name rather than silently rendering nothing.
const allowListRefusal = ({ allowNameList, propertyBagList, sideName }) => {
	if (!Array.isArray(allowNameList) || allowNameList.length === 0) {
		return refuse.byName({ moduleName, what: `renderingAllowList.${sideName} is absent or empty at the seam`, where: 'a side that renders nothing cannot be judged; the declaration requires a non-empty list per side' });
	}
	if (propertyBagList.length === 0) {
		return null;
	}
	const neverPresent = allowNameList.find((oneName) => !propertyBagList.some((oneBag) => oneBag[oneName] !== undefined && oneBag[oneName] !== null && oneBag[oneName] !== ''));
	if (neverPresent !== undefined) {
		return refuse.byName({ moduleName, what: `renderingAllowList.${sideName} names '${neverPresent}', which is present on NONE of the ${propertyBagList.length} element(s) read`, where: 'an allow-list that has stopped describing its graph must not stay green; remove the name or fix the forge' });
	}
	return null;
};

// walkRecordFor — forWalk(): the channel's declared properties readable UNBLINDED; any OTHER blinded name refused on read
const walkRecordFor = ({ record, blindingDeclaration, channelPropertyList }) => {
	const refusedNameSet = new Set(blindingDeclaration.filter((oneName) => channelPropertyList.indexOf(oneName) === -1));
	const properties = new Proxy(
		{ ...record.properties },
		{
			get: (target, propertyName) => {
				if (typeof propertyName === 'string' && refusedNameSet.has(propertyName)) {
					throw refuse.byName({ moduleName, what: `the walk read blinded property '${propertyName}' on ${record.stableId}, which the channel did not declare in channelPropertyList (${channelPropertyList.join(', ')})`, where: 'forWalk() is the SOLE blinding exemption and only for declared channel properties (RULING BF7)' });
				}
				return target[propertyName];
			},
			has: (target, propertyName) => (typeof propertyName === 'string' && refusedNameSet.has(propertyName) ? false : propertyName in target),
			ownKeys: (target) => Reflect.ownKeys(target).filter((oneName) => !(typeof oneName === 'string' && refusedNameSet.has(oneName))),
			getOwnPropertyDescriptor: (target, propertyName) => (typeof propertyName === 'string' && refusedNameSet.has(propertyName) ? undefined : Object.getOwnPropertyDescriptor(target, propertyName)),
		},
	);
	return { stableId: record.stableId, labels: record.labels.slice(), properties };
};

// blindedEdgeFor / walkEdgeFor — the SAME two rules applied to an EDGE's properties (RULING BR6): forEvidence()
// removes every declared blinded name from edge properties too; forWalk() exposes only the declared channel
// properties and refuses any other blinded name on read. An edge is shaped through the node rule with a synthetic
// locator ('from -> to') so the two views can never diverge between nodes and edges.
const edgeLocatorOf = (edge) => `${edge.fromStableId} -[${edge.type}]-> ${edge.toStableId}`;
const blindedEdgeFor = ({ edge, blindingDeclaration }) => {
	const shaped = blindedRecordFor({ record: { stableId: edgeLocatorOf(edge), labels: [], properties: edge.properties }, blindingDeclaration });
	return { fromStableId: edge.fromStableId, toStableId: edge.toStableId, type: edge.type, properties: shaped.properties };
};
const walkEdgeFor = ({ edge, blindingDeclaration, channelPropertyList }) => {
	const shaped = walkRecordFor({ record: { stableId: edgeLocatorOf(edge), labels: [], properties: edge.properties }, blindingDeclaration, channelPropertyList });
	return { fromStableId: edge.fromStableId, toStableId: edge.toStableId, type: edge.type, properties: shaped.properties };
};

const walkViewRefusal = ({ channelPropertyList, blindingDeclaration } = {}) => {
	if (!Array.isArray(channelPropertyList) || channelPropertyList.some((oneName) => !isNonEmptyString(oneName))) {
		return refuse.byName({ moduleName, what: 'forWalk needs channelPropertyList (a list of property names; [] for a document-only walk)', where: 'the declared channel properties are the ONLY unblinded reads' });
	}
	void blindingDeclaration;
	return null;
};

// closed member sets — a Proxy throws by name on any other read (BG-CONTAIN)
const closedShape = ({ target, memberList, shapeName }) =>
	new Proxy(target, {
		get: (innerTarget, propertyName) => {
			if (typeof propertyName === 'string' && memberList.indexOf(propertyName) === -1 && propertyName !== 'then' && propertyName !== 'toJSON' && propertyName !== 'inspect' && propertyName !== 'constructor') {
				throw refuse.byName({ moduleName, what: `${shapeName} has no member '${propertyName}'`, where: `the ${shapeName} member set is CLOSED: ${memberList.join(', ')} (BR-018; SPEC §4.2)` });
			}
			return innerTarget[propertyName];
		},
	});
const closedView = (view) => closedShape({ target: view, memberList: VIEW_MEMBER_LIST, shapeName: 'sourceReader view' });
const closedRetrievalView = (view) => closedShape({ target: view, memberList: RETRIEVAL_VIEW_MEMBER_LIST, shapeName: 'retrieval view' });
// retrievalRecordFor — the ONLY shape the retrieval view ever yields. Built by NAMING the three keys rather
// than by deleting the rest, so a property added to the graph tomorrow cannot appear here by omission.
const retrievalRecordFor = (record) => ({
	stableId: record.stableId,
	embedding: record.properties.embedding,
	embeddingModelVersion: record.properties.embeddingModelVersion,
});

const compareStrings = (leftValue, rightValue) => (leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0);

// textSearchVocabularyFor — the text-node role, its edge type, its vector property and the slot edge types, READ from
// lib/vocabulary and never re-typed (R-BR-1, R-BR-9, BG-NOSUB). A missing constant is refused by name rather than
// interpolated into cypher as 'undefined'.
const textSearchVocabularyFor = () => {
	const { DME_ROLES, EDGE_TYPES, EMBED_TEXT_VECTOR, HUB_DECOMPOSITION_SLOTS, hubEdgeType } = vocabularyLib;
	const requiredConstantList = [
		['DME_ROLES.EMBED_TEXT', DME_ROLES && DME_ROLES.EMBED_TEXT],
		['EDGE_TYPES.EMBEDS_TEXT_OF', EDGE_TYPES && EDGE_TYPES.EMBEDS_TEXT_OF],
		['EMBED_TEXT_VECTOR.propertyName', EMBED_TEXT_VECTOR && EMBED_TEXT_VECTOR.propertyName],
	];
	const missingConstant = requiredConstantList.find(([, constantValue]) => !isNonEmptyString(constantValue));
	if (missingConstant !== undefined) {
		return { error: refuse.byName({ moduleName, what: `lib/vocabulary has no ${missingConstant[0]}`, where: 'the reader names text nodes, their edge and their vector through the vocabulary only (R-BR-1)' }) };
	}
	if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(EMBED_TEXT_VECTOR.propertyName)) {
		return { error: refuse.byName({ moduleName, what: `EMBED_TEXT_VECTOR.propertyName ${JSON.stringify(EMBED_TEXT_VECTOR.propertyName)} is not a property name`, where: 'it reaches cypher by interpolation, so it is validated before it gets there' }) };
	}
	if (typeof hubEdgeType !== 'function' || !Array.isArray(HUB_DECOMPOSITION_SLOTS)) {
		return { error: refuse.byName({ moduleName, what: 'lib/vocabulary has no hubEdgeType function or HUB_DECOMPOSITION_SLOTS list', where: 'slot edge types are hubEdgeType(hubName, slot), never literals (R-BR-9)' }) };
	}
	const undeclaredSlot = Object.keys(CARD_BASE_SLOT_DISPOSITION).find((oneSlot) => HUB_DECOMPOSITION_SLOTS.indexOf(oneSlot) === -1);
	if (undeclaredSlot !== undefined) {
		return { error: refuse.byName({ moduleName, what: `CARD_BASE_SLOT_DISPOSITION names slot '${undeclaredSlot}', which is not in HUB_DECOMPOSITION_SLOTS (${HUB_DECOMPOSITION_SLOTS.join(', ')})`, where: 'the slot rows must be hub decomposition slots' }) };
	}
	return {
		embedTextRole: DME_ROLES.EMBED_TEXT,
		embedsTextOfEdgeType: EDGE_TYPES.EMBEDS_TEXT_OF,
		textVectorPropertyName: EMBED_TEXT_VECTOR.propertyName,
		slotByEdgeTypeFor: (hubName) => Object.keys(CARD_BASE_SLOT_DISPOSITION).reduce((soFar, oneSlot) => ({ ...soFar, [hubEdgeType(hubName, oneSlot)]: oneSlot }), {}),
	};
};

// checkedPropertyNameList — a text edge's propertyNameList must be a non-empty LIST of names. ⟪campaign P3, W-A-1 bridge
// half (P2-deferred)⟫ This was reWidenPropertyNameList, which accepted a one-element list stored as a SCALAR string (R-BR-1a
// ii, the old loader's habit). Replay now keeps propertyNameList a list (graph-contract LIST_VALUED_PROPERTY_NAME_LIST), so
// a scalar is refused by name with everything else that is not a non-empty list of names.
const checkedPropertyNameList = ({ propertyNameList, edgeLocator }) => {
	if (Array.isArray(propertyNameList) && propertyNameList.length > 0 && propertyNameList.every(isNonEmptyString)) {
		return { propertyNameList: propertyNameList.slice() };
	}
	return { error: refuse.byName({ moduleName, what: `text edge ${edgeLocator} carries propertyNameList ${JSON.stringify(propertyNameList)}, which is not a non-empty list of property names`, where: 'the forge writes the sorted names of the properties the text is, and replay keeps it a list at any length (R-BR-1a; graph-contract LIST_VALUED_PROPERTY_NAME_LIST, W-A-1)' }) };
};

// shapeEmbedTextVectorRowList — one record per text edge, built by NAMING its fields (so a property added to the
// graph tomorrow cannot appear by omission), propertyNameList checked, sorted by (textStableId, sourceStableId).
// A text edge reaching a node of another standard is refused by name, never silently dropped.
const shapeEmbedTextVectorRowList = ({ rowList, standardName }) => {
	const recordList = [];
	for (let rowIndex = 0; rowIndex < rowList.length; rowIndex++) {
		const oneRow = rowList[rowIndex];
		const edgeLocator = `${oneRow.textStableId} -> ${oneRow.sourceStableId}`;
		if (oneRow.sourceStandardName !== standardName) {
			return { error: refuse.byName({ moduleName, what: `text edge ${edgeLocator} reaches a node whose _source is ${JSON.stringify(oneRow.sourceStandardName)}, not '${standardName}'`, where: 'a text node describes nodes of its own standard only (R-ET-1)' }) };
		}
		const widened = checkedPropertyNameList({ propertyNameList: oneRow.propertyNameList, edgeLocator });
		if (widened.error) {
			return { error: widened.error };
		}
		recordList.push({ textStableId: oneRow.textStableId, vector: oneRow.vector, embeddingModelVersion: oneRow.embeddingModelVersion, sourceStableId: oneRow.sourceStableId, sourceRole: oneRow.sourceRole, propertyNameList: widened.propertyNameList });
	}
	return { recordList: recordList.sort((leftRecord, rightRecord) => compareStrings(leftRecord.textStableId, rightRecord.textStableId) || compareStrings(leftRecord.sourceStableId, rightRecord.sourceStableId)) };
};

// shapeCardBaseEdgeRowList — the slot edges of the cards read, kept only when their type is hubEdgeType(card's
// hubName, slot) for a slot in CARD_BASE_SLOT_DISPOSITION, sorted by (cardStableId, edgeType, baseStableId). Every
// card read is checked against the required slots, so a card with NO slot edge at all is refused too (R-BR-13).
const shapeCardBaseEdgeRowList = ({ cardRowList, edgeRowList, textSearchVocabulary }) => {
	const hubNameByCardStableId = {};
	const slotByEdgeTypeByHubName = {};
	for (let cardIndex = 0; cardIndex < cardRowList.length; cardIndex++) {
		const oneCardRow = cardRowList[cardIndex];
		if (!isNonEmptyString(oneCardRow.hubName)) {
			return { error: refuse.byName({ moduleName, what: `hub card ${JSON.stringify(oneCardRow.cardStableId)} carries no hubName`, where: 'its slot edge types are hubEdgeType(hubName, slot); every HubReference card carries hubName' }) };
		}
		hubNameByCardStableId[oneCardRow.cardStableId] = oneCardRow.hubName;
		if (slotByEdgeTypeByHubName[oneCardRow.hubName] === undefined) {
			slotByEdgeTypeByHubName[oneCardRow.hubName] = textSearchVocabulary.slotByEdgeTypeFor(oneCardRow.hubName);
		}
	}
	const slotListByCardStableId = {};
	const recordList = [];
	for (let edgeIndex = 0; edgeIndex < edgeRowList.length; edgeIndex++) {
		const oneEdgeRow = edgeRowList[edgeIndex];
		const hubName = hubNameByCardStableId[oneEdgeRow.cardStableId];
		if (hubName === undefined) {
			return { error: refuse.byName({ moduleName, what: `slot edge ${oneEdgeRow.cardStableId} -[${oneEdgeRow.edgeType}]-> ${oneEdgeRow.baseStableId} leaves a card the card read did not return`, where: 'the card read and the edge read name the same tier; a difference means the graph changed between them' }) };
		}
		const slot = slotByEdgeTypeByHubName[hubName][oneEdgeRow.edgeType];
		if (slot === undefined) {
			continue;
		}
		slotListByCardStableId[oneEdgeRow.cardStableId] = (slotListByCardStableId[oneEdgeRow.cardStableId] || []).concat([slot]);
		recordList.push({ cardStableId: oneEdgeRow.cardStableId, edgeType: oneEdgeRow.edgeType, baseStableId: oneEdgeRow.baseStableId, baseRole: oneEdgeRow.baseRole });
	}
	const requiredSlotList = Object.keys(CARD_BASE_SLOT_DISPOSITION).filter((oneSlot) => CARD_BASE_SLOT_DISPOSITION[oneSlot] === 'required');
	for (let cardIndex = 0; cardIndex < cardRowList.length; cardIndex++) {
		const cardStableId = cardRowList[cardIndex].cardStableId;
		const missingSlot = requiredSlotList.find((oneSlot) => (slotListByCardStableId[cardStableId] || []).indexOf(oneSlot) === -1);
		if (missingSlot !== undefined) {
			return { error: refuse.byName({ moduleName, what: `hub card ${JSON.stringify(cardStableId)} has no ${missingSlot} slot edge`, where: `every card carries the required slots (${requiredSlotList.join(', ')}); RANGE alone is optional (R-BR-13)` }) };
		}
	}
	return { recordList: recordList.sort((leftRecord, rightRecord) => compareStrings(leftRecord.cardStableId, rightRecord.cardStableId) || compareStrings(leftRecord.edgeType, rightRecord.edgeType) || compareStrings(leftRecord.baseStableId, rightRecord.baseStableId)) };
};
// closedHookArgs — the argument object handed to a plugin hook: exactly its own keys, nothing else (no judge, no store, no writer)
const closedHookArgs = (hookArgs) => closedShape({ target: hookArgs, memberList: Object.keys(hookArgs), shapeName: 'hook argument object' });
const closedReader = (reader) => closedShape({ target: reader, memberList: READER_MEMBER_LIST, shapeName: 'graphReader' });
const closedWriter = (writer) => closedShape({ target: writer, memberList: WRITER_MEMBER_LIST, shapeName: 'graphWriter' });

// ⟪ctdlHub P6⟫ declaredCorrespondenceEdgeRefusal — the declared bridge's write seam: returns an Error or null. The edge type is
// DECLARED_CORRESPONDENCE only; the properties are DECLARED_CORRESPONDENCE_PROPERTY_NAME_LIST exactly (every one present);
// sourcePredicate is a CURIE kept verbatim and never a SKOS match predicate's short form; declaredBy and subjectSource name the
// pairing's source; the tier is spec-authoritative; the subject is a node of the source and the object a BASE node of
// objectStandardName — never a HubReference (a hub card is a match edge's object, not a correspondence's).
// (read at CALL time from vocabularyLib, as the text-search vocabulary below is: the module-load destructure above predates
// these rows and the vocabulary's require cycle makes a top-level read of a later row unsafe)
const declaredCorrespondenceEdgeRefusal = ({ subjectStableId, objectStableId, objectStandardName, edgeType, edgeProperties, sourceStandardName, subjectEndpoint, objectEndpoint } = {}) => {
	const { EDGE_TYPES, PROVENANCE_TIER, DECLARED_CORRESPONDENCE_PROPERTY_NAME_LIST } = vocabularyLib;
	const DECLARED_CORRESPONDENCE_REQUIRED_VALUE_BY_NAME = { provenanceTier: PROVENANCE_TIER.SPEC_AUTHORITATIVE, resolution: 'specified', mappingKind: MAPPING_KIND_BY_RESOLUTION.specified };
	if (!isNonEmptyString(subjectStableId) || !isNonEmptyString(objectStableId) || !isNonEmptyString(objectStandardName)) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: subjectStableId ${JSON.stringify(subjectStableId)} / objectStableId ${JSON.stringify(objectStableId)} / objectStandardName ${JSON.stringify(objectStandardName)}`, where: 'both endpoints by stableId, and the standard the object must belong to' });
	}
	if (edgeType !== EDGE_TYPES.DECLARED_CORRESPONDENCE) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: edgeType '${edgeType}' is not ${EDGE_TYPES.DECLARED_CORRESPONDENCE}`, where: 'a declared bridge writes DECLARED_CORRESPONDENCE and nothing else; it never writes a match edge (R6)' });
	}
	if (!isPlainObject(edgeProperties)) {
		return refuse.byName({ moduleName, what: 'writeDeclaredCorrespondenceEdge: edgeProperties is not an object', where: 'DECLARED_CORRESPONDENCE_PROPERTY_NAME_LIST' });
	}
	const outside = Object.keys(edgeProperties).find((oneName) => DECLARED_CORRESPONDENCE_PROPERTY_NAME_LIST.indexOf(oneName) === -1);
	if (outside !== undefined) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: edge property '${outside}' is outside DECLARED_CORRESPONDENCE_PROPERTY_NAME_LIST (${DECLARED_CORRESPONDENCE_PROPERTY_NAME_LIST.join(', ')})`, where: 'the closed set' });
	}
	const missing = DECLARED_CORRESPONDENCE_PROPERTY_NAME_LIST.find((oneName) => edgeProperties[oneName] === undefined || edgeProperties[oneName] === null || edgeProperties[oneName] === '');
	if (missing !== undefined) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: edge property '${missing}' is absent`, where: 'every DECLARED_CORRESPONDENCE edge carries the whole closed set' });
	}
	const wrongValueName = Object.keys(DECLARED_CORRESPONDENCE_REQUIRED_VALUE_BY_NAME).find((oneName) => edgeProperties[oneName] !== DECLARED_CORRESPONDENCE_REQUIRED_VALUE_BY_NAME[oneName]);
	if (wrongValueName !== undefined) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: ${wrongValueName} is ${JSON.stringify(edgeProperties[wrongValueName])}, not ${JSON.stringify(DECLARED_CORRESPONDENCE_REQUIRED_VALUE_BY_NAME[wrongValueName])}`, where: 'a declared correspondence is specified, authored, spec-authoritative' });
	}
	// ⟪hubGeneration phase 0⟫ the basis is one whose acquisition row writes DECLARED_CORRESPONDENCE (declared, declaredNodeIdentity), read off
	// the registry's edgeShapeKind, never a literal: a basis that writes match edges cannot come through this door
	if (declaredCorrespondenceMatchBasisList().indexOf(edgeProperties.matchBasis) === -1) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: matchBasis is ${JSON.stringify(edgeProperties.matchBasis)}, not one of ${declaredCorrespondenceMatchBasisList().join(', ')}`, where: 'a declared correspondence comes from a basis whose SOURCE_ACQUISITION_REGISTRY row names edgeShapeKind declaredCorrespondenceToBaseNode' });
	}
	if (!/^[a-z][A-Za-z0-9]*:[A-Za-z][A-Za-z0-9]*$/.test(String(edgeProperties.sourcePredicate)) || SKOS_PREDICATES.indexOf(edgeProperties.sourcePredicate) !== -1) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: sourcePredicate ${JSON.stringify(edgeProperties.sourcePredicate)} is not a verbatim CURIE`, where: 'the source\'s predicate as published (owl:equivalentClass, skos:narrowMatch, …), never a translated match predicate' });
	}
	if (edgeProperties.declaredBy !== sourceStandardName || edgeProperties.subjectSource !== sourceStandardName) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: declaredBy '${edgeProperties.declaredBy}' / subjectSource '${edgeProperties.subjectSource}' is not the pairing's source '${sourceStandardName}'`, where: 'the standard that published the assertion is the source the walk read' });
	}
	if (edgeProperties.objectSource !== objectStandardName) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: objectSource '${edgeProperties.objectSource}' is not the target standard '${objectStandardName}'`, where: 'the object standard is the bridge target' });
	}
	if (subjectEndpoint === null) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: subject ${subjectStableId} is not in the graph`, where: 'both endpoints exist before a declared edge is written' });
	}
	if (subjectEndpoint !== undefined && subjectEndpoint.sourceStandardName !== undefined && subjectEndpoint.sourceStandardName !== sourceStandardName) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: subject ${subjectStableId} is a '${subjectEndpoint.sourceStandardName}' node, not '${sourceStandardName}'`, where: 'a declared correspondence starts at a node the source owns' });
	}
	if (objectEndpoint === null) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: object ${objectStableId} is not in the graph`, where: 'the resolved target must exist' });
	}
	if (objectEndpoint !== undefined && (HUB_LAYER_LABEL_LIST.some((oneLabel) => objectEndpoint.labels.indexOf(oneLabel) !== -1) || objectEndpoint.sourceStandardName !== objectStandardName)) {
		return refuse.byName({ moduleName, what: `writeDeclaredCorrespondenceEdge: object ${objectStableId} is not a base node of '${objectStandardName}' (labels ${objectEndpoint.labels.join(', ')}, _source ${objectEndpoint.sourceStandardName})`, where: 'a declared correspondence reaches a BASE node of the target standard, never a hub card' });
	}
	return null;
};

// ⟪ctdlHub P6, R-3⟫ the STRUCTURAL producer's doors: a family reader (the family's base records) and a structural writer (one per
// family pair), each a closed shape of its own, so neither can be mistaken for a bridge's reader or writer
const FAMILY_READER_MEMBER_LIST = Object.freeze(['readFamilyRecords', 'close']);
const STRUCTURAL_WRITER_MEMBER_LIST = Object.freeze(['writeStructuralEdge', 'close']);
const closedFamilyReader = (reader) => closedShape({ target: reader, memberList: FAMILY_READER_MEMBER_LIST, shapeName: 'familyReader' });
const closedStructuralWriter = (writer) => closedShape({ target: writer, memberList: STRUCTURAL_WRITER_MEMBER_LIST, shapeName: 'structuralWriter' });
// the closed property set of a structural family edge: the July producer's, provenanceSource now the producer's name (A3) and
// owner (':golden', a July artefact) gone
const STRUCTURAL_EDGE_PROPERTY_NAME_LIST = Object.freeze(['provenanceTier', 'provenanceSource', 'bridgeAuthored', 'crossRefLocator']);
const STRUCTURAL_FAMILY_EDGE_TYPE_LIST = Object.freeze(['HAS_PROPERTY', 'REFERENCES', 'SUBCLASS_OF', 'HAS_OPTION_SET']);
const familyConstructionRefusal = ({ inGraph, standardNameList, roleText } = {}) => {
	if (!isPlainObject(inGraph)) {
		return refuse.byName({ moduleName, what: `${roleText}: inGraph is absent`, where: 'the materialized dependency GraphHandle; there is no default' });
	}
	if (!Array.isArray(standardNameList) || standardNameList.length < 2 || standardNameList.some((oneName) => !isNonEmptyString(oneName)) || new Set(standardNameList).size !== standardNameList.length) {
		return refuse.byName({ moduleName, what: `${roleText}: standard names ${JSON.stringify(standardNameList)}`, where: 'at least two distinct _source names (the family, or the pair)' });
	}
	return null;
};
// structuralEdgeRefusal — the structural writer's seam: returns an Error or null. Both endpoints are BASE nodes of the pair (never
// a hub-layer node), of two DIFFERENT standards of it; the type is one of the four family types; the properties are the closed set.
const structuralEdgeRefusal = ({ fromStableId, toStableId, edgeType, edgeProperties, pairStandardNameList, fromEndpoint, toEndpoint } = {}) => {
	if (!isNonEmptyString(fromStableId) || !isNonEmptyString(toStableId)) {
		return refuse.byName({ moduleName, what: `writeStructuralEdge: fromStableId ${JSON.stringify(fromStableId)} / toStableId ${JSON.stringify(toStableId)}`, where: 'both endpoints by stableId' });
	}
	if (STRUCTURAL_FAMILY_EDGE_TYPE_LIST.indexOf(edgeType) === -1) {
		return refuse.byName({ moduleName, what: `writeStructuralEdge: edgeType '${edgeType}' is not a family structure type (${STRUCTURAL_FAMILY_EDGE_TYPE_LIST.join(', ')})`, where: 'the locator table names one of the four July family types; a structural producer writes nothing else' });
	}
	if (!isPlainObject(edgeProperties)) {
		return refuse.byName({ moduleName, what: 'writeStructuralEdge: edgeProperties is not an object', where: 'STRUCTURAL_EDGE_PROPERTY_NAME_LIST' });
	}
	const outside = Object.keys(edgeProperties).find((oneName) => STRUCTURAL_EDGE_PROPERTY_NAME_LIST.indexOf(oneName) === -1);
	const missing = STRUCTURAL_EDGE_PROPERTY_NAME_LIST.find((oneName) => edgeProperties[oneName] === undefined || edgeProperties[oneName] === null || edgeProperties[oneName] === '');
	if (outside !== undefined || missing !== undefined) {
		return refuse.byName({ moduleName, what: `writeStructuralEdge: properties ${JSON.stringify(Object.keys(edgeProperties))} (${outside !== undefined ? `outside: ${outside}` : `missing: ${missing}`})`, where: `exactly ${STRUCTURAL_EDGE_PROPERTY_NAME_LIST.join(', ')}` });
	}
	if (edgeProperties.provenanceTier !== vocabularyLib.PROVENANCE_TIER.STRUCTURAL || edgeProperties.bridgeAuthored !== true || !/^[a-z][A-Za-z0-9]*:[A-Za-z][A-Za-z0-9]*$/.test(String(edgeProperties.crossRefLocator)) || !/^[a-z][A-Za-z0-9]*$/.test(String(edgeProperties.provenanceSource))) {
		return refuse.byName({ moduleName, what: `writeStructuralEdge: properties ${JSON.stringify(edgeProperties)}`, where: "provenanceTier 'structural', bridgeAuthored true, crossRefLocator a CURIE, provenanceSource the producer's lowerCamel name" });
	}
	if (fromEndpoint === null || toEndpoint === null) {
		return refuse.byName({ moduleName, what: `writeStructuralEdge: endpoint ${fromEndpoint === null ? fromStableId : toStableId} is absent from inGraph`, where: 'the identity join only ever names nodes it read; an absent one is a defect, never skipped' });
	}
	if (fromEndpoint !== undefined && toEndpoint !== undefined) {
		const hubLayerEndpoint = [fromEndpoint, toEndpoint].find((oneEndpoint) => HUB_LAYER_LABEL_LIST.some((oneLabel) => oneEndpoint.labels.indexOf(oneLabel) !== -1));
		if (hubLayerEndpoint !== undefined || pairStandardNameList.indexOf(fromEndpoint.sourceStandardName) === -1 || pairStandardNameList.indexOf(toEndpoint.sourceStandardName) === -1 || fromEndpoint.sourceStandardName === toEndpoint.sourceStandardName) {
			return refuse.byName({ moduleName, what: `writeStructuralEdge: ${fromStableId} (${fromEndpoint.sourceStandardName}) → ${toStableId} (${toEndpoint.sourceStandardName}) is not a base-to-base edge between the two standards of [${pairStandardNameList.join(', ')}]`, where: 'a family edge joins two DIFFERENT family standards\' base nodes; an intra-standard edge is the forge\'s, a hub card is no endpoint' });
		}
	}
	return null;
};

// mappingEdgeRefusal — the §6 write seam: returns an Error or null
const mappingEdgeRefusal = ({ subjectStableId, objectStableId, edgeType, edgeProperties, sourceStandardName, subjectEndpoint, objectEndpoint } = {}) => {
	if (!isNonEmptyString(subjectStableId) || !isNonEmptyString(objectStableId)) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: subjectStableId ${JSON.stringify(subjectStableId)} / objectStableId ${JSON.stringify(objectStableId)}`, where: 'both endpoints are named by stableId, read off the record (BR-031)' });
	}
	if (PREDICATE_BY_EDGE_TYPE[edgeType] === undefined) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: edgeType '${edgeType}' is not in SKOS_EDGE_TYPES (${Object.keys(PREDICATE_BY_EDGE_TYPE).join(', ')})`, where: 'a mapping edge is typed by its SKOS relation (§6, BG-CONSERV b)' });
	}
	if (!isPlainObject(edgeProperties)) {
		return refuse.byName({ moduleName, what: 'writeMappingEdge: edgeProperties is not an object', where: 'the closed MAPPING_PROPERTIES set' });
	}
	// a RETIRED property is refused with its own reason before the closed-set check would refuse it as merely unknown
	const retiredName = Object.keys(RETIRED_MAPPING_PROPERTY_REASON_BY_NAME).find((oneName) => Object.prototype.hasOwnProperty.call(edgeProperties, oneName));
	if (retiredName !== undefined) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: a mapping edge carries '${retiredName}' (${JSON.stringify(edgeProperties[retiredName])})`, where: RETIRED_MAPPING_PROPERTY_REASON_BY_NAME[retiredName] });
	}
	const outside = Object.keys(edgeProperties).find((oneName) => MAPPING_PROPERTY_NAME_LIST.indexOf(oneName) === -1);
	if (outside !== undefined) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: edge property '${outside}' is outside vocabulary.MAPPING_PROPERTIES (${MAPPING_PROPERTY_NAME_LIST.join(', ')})`, where: 'the CLOSED SET check (RULING BF12); add a vocabulary row in its own named commit or drop the property' });
	}
	const missing = EVERY_EDGE_REQUIRED_PROPERTY_LIST.find((oneName) => edgeProperties[oneName] === undefined || edgeProperties[oneName] === null || edgeProperties[oneName] === '');
	if (missing !== undefined) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: edge property '${missing}' is absent`, where: 'every mapping edge carries the three properties, the hash, the sources/versions and the provenance (§5.7, BG-THREE)' });
	}
	const edgeProducerKind = PRODUCER_KIND_BY_MATCH_BASIS[edgeProperties.matchBasis];
	const dispositionRow = EDGE_PROPERTY_DISPOSITION_BY_PRODUCER_KIND[edgeProducerKind];
	if (dispositionRow === undefined) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: matchBasis '${edgeProperties.matchBasis}' names no producerKind, so the producer-conditional edge properties have no disposition`, where: 'PRODUCER_KIND_BY_MATCH_BASIS and EDGE_PROPERTY_DISPOSITION_BY_PRODUCER_KIND must both carry a row for every basis' });
	}
	for (let nameIndex = 0; nameIndex < PRODUCER_CONDITIONAL_EDGE_PROPERTY_NAME_LIST.length; nameIndex++) {
		const oneName = PRODUCER_CONDITIONAL_EDGE_PROPERTY_NAME_LIST[nameIndex];
		const disposition = dispositionRow[oneName];
		const oneValue = edgeProperties[oneName];
		if (disposition === 'required' && (oneValue === undefined || oneValue === null || oneValue === '')) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: an '${edgeProducerKind}' edge lacks '${oneName}'`, where: 'an authored mapping names WHO asserted it and WHAT FIELD it matched on; both are required on every authored edge (§5.7, BG-THREE)' });
		}
		if (disposition === 'forbidden' && Object.prototype.hasOwnProperty.call(edgeProperties, oneName)) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: an '${edgeProducerKind}' edge carries '${oneName}' (${JSON.stringify(oneValue)})`, where: 'nobody AUTHORED an inferred mapping and it matched on no FIELD — the key must be ABSENT, not null, not a borrowed one; the producer is named by producerKind, mappingKind and mappingSource (RULING 2026-08-17 amending §11.7 (c)(d))' });
		}
	}
	if (SKOS_PREDICATES.indexOf(edgeProperties.predicate) === -1) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: predicate '${edgeProperties.predicate}' is not SKOS`, where: 'SKOS_PREDICATES' });
	}
	if (EDGE_TYPE_BY_PREDICATE[edgeProperties.predicate] !== edgeType) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: predicate '${edgeProperties.predicate}' disagrees with edgeType '${edgeType}' (which is ${PREDICATE_BY_EDGE_TYPE[edgeType]})`, where: 'the predicate property EQUALS the edge type\'s relation (BG-THREE c)' });
	}
	const justificationRefusal = sssomJustificationRefusal(edgeProperties[MAPPING_PROPERTIES.MAPPING_METHOD]);
	if (justificationRefusal) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: ${justificationRefusal}`, where: `the three: ${SSSOM_JUSTIFICATIONS.join(', ')}` });
	}
	if (edgeProperties.resolution === 'judged') {
		const missingJudged = JUDGED_ONLY_PROPERTY_LIST.find((oneName) => edgeProperties[oneName] === undefined || edgeProperties[oneName] === null);
		if (missingJudged !== undefined) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: a judged edge lacks '${missingJudged}'`, where: 'judged ⇒ mappingConfidence + judgeIdentity + rendererVersion + decisionBlockHash (§6)' });
		}
		const mappingConfidence = edgeProperties[MAPPING_PROPERTIES.MAPPING_CONFIDENCE];
		if (typeof mappingConfidence !== 'number' || !Number.isFinite(mappingConfidence) || mappingConfidence < 0 || mappingConfidence > 1) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: mappingConfidence ${JSON.stringify(mappingConfidence)} is not a number from 0 to 1`, where: 'the judge\'s confidence, on every judged edge (lane P, 2026-10-04)' });
		}
		// W-B-1: the identity itself is held to the general grammar (the registry check below names the provider)
		if (!JUDGE_IDENTITY_PATTERN.test(String(edgeProperties[MAPPING_PROPERTIES.JUDGE_IDENTITY]))) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: judgeIdentity ${JSON.stringify(edgeProperties[MAPPING_PROPERTIES.JUDGE_IDENTITY])} does not match JUDGE_IDENTITY_PATTERN`, where: '<providerName>:<providerTail> (vocabulary.JUDGE_IDENTITY_PATTERN, W-B-1)' });
		}
		// W-B-3 (G7): the judge's own numbers travel together, each finite and in its range
		const summaryPresentList = JUDGE_SUMMARY_EDGE_PROPERTY_LIST.filter((oneName) => Object.prototype.hasOwnProperty.call(edgeProperties, oneName));
		if (summaryPresentList.length !== 0 && summaryPresentList.length !== JUDGE_SUMMARY_EDGE_PROPERTY_LIST.length) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: a judged edge carries ${summaryPresentList.join(', ')} but not ${JUDGE_SUMMARY_EDGE_PROPERTY_LIST.filter((oneName) => summaryPresentList.indexOf(oneName) === -1).join(', ')}`, where: "the judge's numbers are carried together or not at all (JUDGE_SUMMARY_EDGE_PROPERTY_LIST, G7)" });
		}
		const outOfRangeName = summaryPresentList.find((oneName) => typeof edgeProperties[oneName] !== 'number' || !Number.isFinite(edgeProperties[oneName]) || edgeProperties[oneName] < JUDGE_SUMMARY_EDGE_RANGE_BY_NAME[oneName][0] || edgeProperties[oneName] > JUDGE_SUMMARY_EDGE_RANGE_BY_NAME[oneName][1]);
		if (outOfRangeName !== undefined) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: ${outOfRangeName} ${JSON.stringify(edgeProperties[outOfRangeName])} is not a finite number in [${JUDGE_SUMMARY_EDGE_RANGE_BY_NAME[outOfRangeName].join(', ')}]`, where: 'JUDGE_SUMMARY_EDGE_RANGE_BY_NAME (W-B-3)' });
		}
		// W-B-4: the judge's text, when present, is a non-empty string
		if (Object.prototype.hasOwnProperty.call(edgeProperties, MAPPING_PROPERTIES.MAPPING_RATIONALE) && !isNonEmptyString(edgeProperties[MAPPING_PROPERTIES.MAPPING_RATIONALE])) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: mappingRationale ${JSON.stringify(edgeProperties[MAPPING_PROPERTIES.MAPPING_RATIONALE])} is not a non-empty string`, where: "present iff the frozen record carries the judge's text (W-B-4)" });
		}
	} else if (edgeProperties.resolution === 'specified') {
		const present = JUDGED_ONLY_PROPERTY_LIST.concat(JUDGED_OPTIONAL_PROPERTY_LIST).find((oneName) => Object.prototype.hasOwnProperty.call(edgeProperties, oneName));
		if (present !== undefined) {
			return refuse.byName({ moduleName, what: `writeMappingEdge: a specified edge carries '${present}' (${JSON.stringify(edgeProperties[present])})`, where: "specified ⇒ NO confidence, judge identity, judge numbers or judge text — the key must be ABSENT, not null, not 1.0 (C1, BG-P5 b)" });
		}
	} else {
		return refuse.byName({ moduleName, what: `writeMappingEdge: resolution '${edgeProperties.resolution}' is not specified | judged`, where: 'RESOLUTION_LIST' });
	}
	// ⟪lane P, 2026-10-04⟫ WHAT KIND of claim and WHO made it: each from its closed vocabulary, and the two held to each
	// other and to the resolution, so an edge cannot say 'inferred' while naming a crosswalk, or 'authored' while judged
	if (MAPPING_KIND_LIST.indexOf(edgeProperties.mappingKind) === -1) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: mappingKind ${JSON.stringify(edgeProperties.mappingKind)} is not in MAPPING_KIND_LIST (${MAPPING_KIND_LIST.join(', ')})`, where: 'vocabulary.MAPPING_KIND (lane P, 2026-10-04)' });
	}
	if (MAPPING_KIND_BY_RESOLUTION[edgeProperties.resolution] !== edgeProperties.mappingKind) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: mappingKind '${edgeProperties.mappingKind}' disagrees with resolution '${edgeProperties.resolution}' (which is ${MAPPING_KIND_BY_RESOLUTION[edgeProperties.resolution]})`, where: 'vocabulary.MAPPING_KIND_BY_RESOLUTION: a judged edge is inferred (the debug judge\'s too), a specified edge authored' });
	}
	const sourceRefusal = mappingSourceRefusal(edgeProperties.mappingSource);
	if (sourceRefusal) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: ${sourceRefusal}`, where: 'vocabulary.MAPPING_SOURCE_FAMILY: <family>-<name> (lane P, 2026-10-04)' });
	}
	const sourceFamily = mappingSourceFamilyOf(edgeProperties.mappingSource);
	if (MAPPING_KIND_BY_MAPPING_SOURCE_FAMILY[sourceFamily] !== edgeProperties.mappingKind) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: mappingSource '${edgeProperties.mappingSource}' is a '${sourceFamily}' source, which is ${MAPPING_KIND_BY_MAPPING_SOURCE_FAMILY[sourceFamily]}, but mappingKind is '${edgeProperties.mappingKind}'`, where: 'vocabulary.MAPPING_KIND_BY_MAPPING_SOURCE_FAMILY' });
	}
	const sourceName = edgeProperties.mappingSource.slice(sourceFamily.length + MAPPING_SOURCE_SEPARATOR.length);
	const registeredSourceNameList = REGISTERED_SOURCE_NAME_LIST_BY_FAMILY[sourceFamily];
	if (registeredSourceNameList !== undefined && registeredSourceNameList.indexOf(sourceName) === -1) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: mappingSource '${edgeProperties.mappingSource}' names '${sourceName}', which is not registered for the '${sourceFamily}' family (${registeredSourceNameList.join(', ')})`, where: 'judgeProviderRegistry.JUDGE_PROVIDER_ROW_LIST: a bridge source is named from the registry, never a literal' });
	}
	// a judge held to a FIXED confidence (the debug judge: 0) may not appear surer than that
	const fixedConfidence = FIXED_MAPPING_CONFIDENCE_BY_MAPPING_SOURCE[edgeProperties.mappingSource];
	if (fixedConfidence !== undefined && edgeProperties[MAPPING_PROPERTIES.MAPPING_CONFIDENCE] !== fixedConfidence) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: a '${edgeProperties.mappingSource}' edge carries mappingConfidence ${JSON.stringify(edgeProperties[MAPPING_PROPERTIES.MAPPING_CONFIDENCE])}, not its fixed ${fixedConfidence}`, where: 'judgeProviderRegistry.FIXED_MAPPING_CONFIDENCE_BY_PROVIDER_NAME: the debug judge took candidate 1 unconditionally, so nothing informed its edges (TQ, 2026-10-04)' });
	}
	if (!Array.isArray(edgeProperties.attestationChannelList) || edgeProperties.attestationChannelList.length === 0) {
		return refuse.byName({ moduleName, what: 'writeMappingEdge: attestationChannelList must be a non-empty list', where: 'attestation channels are DATA on the edge (BR-045)' });
	}
	if (subjectEndpoint === null || subjectEndpoint === undefined) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: subject endpoint '${subjectStableId}' is absent from inGraph`, where: 'the writer refuses a missing endpoint by name (§5.7)' });
	}
	if (objectEndpoint === null || objectEndpoint === undefined) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: object endpoint '${objectStableId}' is absent from inGraph`, where: 'the writer refuses a missing endpoint by name — it never re-derives (BG-P2 c)' });
	}
	if (!Array.isArray(objectEndpoint.labels) || objectEndpoint.labels.indexOf(HUB_REFERENCE_LABEL) === -1) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: object endpoint '${objectStableId}' is not a ${HUB_REFERENCE_LABEL}`, where: 'conservativity: a mapping edge points at a hub card (BG-CONSERV a)' });
	}
	if (objectEndpoint.referenceTier !== undefined && objectEndpoint.referenceTier !== objectReferenceTierFor(edgeProperties.matchBasis)) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: object endpoint '${objectStableId}' is a '${objectEndpoint.referenceTier}'-tier card and matchBasis '${edgeProperties.matchBasis}' reaches '${objectReferenceTierFor(edgeProperties.matchBasis)}' cards`, where: 'NO edge to a value-tier card exists in v1 (BR-080, BG-VALUE c); a basis reaches the tier its acquisition row names (objectReferenceTier: term for declared identity, ctdlHub P6)' });
	}
	if (subjectEndpoint.sourceStandardName !== sourceStandardName) {
		return refuse.byName({ moduleName, what: `writeMappingEdge: subject endpoint '${subjectStableId}' has _source ${JSON.stringify(subjectEndpoint.sourceStandardName)}, not the pairing's source '${sourceStandardName}'`, where: 'conservativity (BG-CONSERV a)' });
	}
	return null;
};

module.exports = {
	HUB_DEFINITION_LABEL,
	HUB_LAYER_LABEL_LIST,
	HUB_REFERENCE_LABEL,
	CARD_LIST_SLOT_LIST,
	CARD_REQUIRED_PROPERTY_LIST,
	READER_MEMBER_LIST,
	declaredCorrespondenceEdgeRefusal,
	FAMILY_READER_MEMBER_LIST,
	STRUCTURAL_WRITER_MEMBER_LIST,
	STRUCTURAL_EDGE_PROPERTY_NAME_LIST,
	STRUCTURAL_FAMILY_EDGE_TYPE_LIST,
	closedFamilyReader,
	closedStructuralWriter,
	familyConstructionRefusal,
	structuralEdgeRefusal,
	TERM_REFERENCE_TIER,
	shapeHubTermCardList,
	VIEW_MEMBER_LIST,
	RETRIEVAL_VIEW_MEMBER_LIST,
	RETRIEVAL_RECORD_KEY_LIST,
	EMBED_TEXT_VECTOR_FIELD_NAME_LIST,
	CARD_BASE_EDGE_FIELD_NAME_LIST,
	CARD_BASE_SLOT_DISPOSITION,
	WRITER_MEMBER_LIST,
	EVERY_EDGE_REQUIRED_PROPERTY_LIST,
	EDGE_PROPERTY_DISPOSITION_BY_PRODUCER_KIND,
	PRODUCER_CONDITIONAL_EDGE_PROPERTY_NAME_LIST,
	JUDGED_ONLY_PROPERTY_LIST,
	PREDICATE_BY_EDGE_TYPE,
	readerConstructionRefusal,
	writerConstructionRefusal,
	listSlotRefusal,
	checkedPropertyNameList,
	shapeHubCardList,
	withoutEmbedding,
	blindedRecordFor,
	allowListedPropertiesFor,
	allowListedRecordFor,
	allowListRefusal,
	retrievalRecordFor,
	textSearchVocabularyFor,

	shapeEmbedTextVectorRowList,
	shapeCardBaseEdgeRowList,
	closedRetrievalView,
	walkRecordFor,
	blindedEdgeFor,
	walkEdgeFor,
	walkViewRefusal,
	closedView,
	closedHookArgs,
	closedReader,
	closedWriter,
	mappingEdgeRefusal,
	moduleName,
};
