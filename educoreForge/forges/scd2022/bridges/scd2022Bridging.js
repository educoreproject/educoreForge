'use strict';

// scd2022Bridging.js — the STANDARD half of the one bridge from the SCD 2022 edition (odite P1c, rulings R4 to R6, DECOROUS_INKWELL
// GO 2026-12-05; lib/bridge-framework/standardBridgingContract.js). The 2022 forge relates nothing to any other standard (FBB-001).
// Linking is this file's job, and it has one kind: THE EDITION PAIRING.
//
// Each 2022 row (6 classes, 42 properties, 2 option sets, 8 option values) becomes ONE DECLARED_CORRESPONDENCE edge to the BASE node
// of the working draft (forges/scd) with the same class and alias, predicate edc:revisedAs (subject: the 2022 row; object: the draft
// row it was revised as). Nothing is judged. The rule and the predicate are data (scd2022EditionPairing.json): the raw target is the
// 2022 stableId with its prefix rewritten, resolved by a stableIdTemplate citation rule against the draft's nodes. A row with no draft
// twin is an ORPHAN named in the frozen block, never a nearest match (R6).
//
// WHO ASSERTS IT (R5). EDUcore asserts the pairing, under identity rule 2 (README_identityRules.md); neither edition states it. The
// edge's declaredBy field reads 'SCD-2022' only because the door, writeDeclaredCorrespondenceEdge (lib/bridge-framework/
// graphSeamRules.js), requires declaredBy === subjectSource === the pairing's source. mappingProvider names EDUcore as the asserting
// party. The citation pairing kind (pairByCitationToken) is the framework's mechanism for a declared link to a non-hub standard's
// exact node (the usecase and dcterms precedents); here it carries a revision, not a citation in the bibliographic sense.

const path = require('path');
const vocabularyLib = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const editionPairing = require(path.join(__dirname, 'scd2022EditionPairing.json'));
const scd2022Identity = require(path.join(__dirname, '..', 'lib', 'scd2022Identity'));

const { DME_ROLES } = vocabularyLib;

const FACET_NAME = 'ScdEdition';
const CHANNEL_EDITION_ROW = 'editionRowChannel';
const STABLE_ID_PROPERTY_NAME = 'stableId';
const REVISED_AS_PREDICATE = 'edc:revisedAs';

// the pairing file is refused BY NAME when the bundle loads if it names what this file cannot compose honestly
const pairingRefusalList = [
	editionPairing.subjectStableIdPrefix === scd2022Identity.STABLE_ID_PREFIX ? '' : `subjectStableIdPrefix '${editionPairing.subjectStableIdPrefix}' is not the identity rule's '${scd2022Identity.STABLE_ID_PREFIX}' (lib/scd2022Identity.js)`,
	editionPairing.sourcePredicate === REVISED_AS_PREDICATE ? '' : `sourcePredicate '${editionPairing.sourcePredicate}' is not ${REVISED_AS_PREDICATE}, the predicate ruled for the edition pairing (R4)`,
	Array.isArray(editionPairing.citationTargetRuleList) && editionPairing.citationTargetRuleList.length > 0 ? '' : 'citationTargetRuleList is empty: a raw target would resolve by no rule',
	Array.isArray(editionPairing.pairedRoleList) && editionPairing.pairedRoleList.length > 0 && editionPairing.pairedRoleList.every((oneRole) => Object.values(DME_ROLES).indexOf(oneRole) !== -1) ? '' : `pairedRoleList ${JSON.stringify(editionPairing.pairedRoleList)} names no role, or a role outside DME_ROLES`,
].filter((refusalText) => refusalText !== '');
if (pairingRefusalList.length > 0) {
	throw new Error(`scd2022Bridging: scd2022EditionPairing.json REFUSED: ${pairingRefusalList.join('; ')}`);
}

const mappingProvider = Object.freeze({
	url: 'https://opensource.ieee.org/ltsc/scd-staging',
	verifiedBy: {
		sessionName: 'INGENIOUS_SNUFFBOX',
		date: '2026-12-04',
		note: 'EDUcore asserts this pairing, under SCD identity rule 2 (forges/scd2022/README_identityRules.md): a row of the 2022 edition (scd-staging fbf2a0f6, the community Markdown of IEEE 1484.20.3-2022) is revised as the row of the same class and alias in the working draft (scd-staging 439f092f). Neither edition states it. The edge field declaredBy reads SCD-2022 only because the bridge door requires declaredBy to equal the subject source (DECOROUS_INKWELL ruling R5, odite P1c).',
	},
});

const declarationTemplate = Object.freeze({
	standardKey: 'scd2022',
	pluginVersion: '1.0.0',
	producerKind: 'authored',
	matchBasis: 'declared',
	mappingProvider,
	// the 2022 edition states no namespace IRI of its own, so the CURIE expands to EDUcore's urn form for the standard
	sourceCuriePrefix: { prefix: 'scd2022', iri: 'urn:educore:scd2022:' },
	subjectCuriePrefix: 'scd2022',
	sourceChannelList: [
		{
			channelKey: CHANNEL_EDITION_ROW,
			sourceKind: 'forgedGraph',
			tier: 'property',
			disposition: 'walk',
			absentTargetSentinelList: [''],
			channelPropertyList: [STABLE_ID_PROPERTY_NAME],
			columnClassification: {
				subjectIdentityColumnList: [],
				tupleFieldColumnList: [STABLE_ID_PROPERTY_NAME],
				sourceLabelColumnList: [],
				carriedRecordColumnList: [],
				evidenceOnlyColumnList: [],
				consistencyCheckColumnList: [],
				ignoredColumnList: [],
			},
		},
	],
	subjectIdentity: { kind: 'forgedNode', property: 'stableId' },
	tupleFieldColumnMap: {
		canonicalKey: { column: STABLE_ID_PROPERTY_NAME, transform: 'identity' },
	},
	predicateSource: {
		kind: 'declaredPredicate',
		predicateList: [REVISED_AS_PREDICATE],
		assertedBy: {
			documentName: 'EDUcore, SCD identity rule 2 (forges/scd2022/README_identityRules.md and bridges/scd2022EditionPairing.json), over IEEE 1484.20.3-2022 (scd-staging fbf2a0f6) and the working draft (scd-staging 439f092f)',
			citation: "Neither edition names the other's rows. EDUcore states the relation: a 2022 row is revised as the draft row of the same class and alias. The predicate is EDUcore's declared term edc:revisedAs (https://w3id.org/EDUcore/revisedAs; DECOROUS_INKWELL ruling R4, odite P1c): text may differ; no SKOS match and no shared IRI is asserted.",
		},
	},
	evidenceColumnMap: { subject: [], assertion: [] },
	consistencyCheckColumnList: [],
	segmentNormalisationRuleList: [],
	classSideRemodelTable: [],
	evidenceHooksDeclared: { nominate: false, walkEvidence: false, globalGuidance: false },
	compatibilityDeclarationList: [],
});

const standardBridging = Object.freeze({
	standardKey: 'scd2022',
	bridgeNameStem: 'scd2022',
	facetList: [
		{
			facetName: FACET_NAME,
			declarationTemplate,
			subjectRenderingAllowList: null,
			pairByHubToken: {},
			pairByCitationToken: {
				[editionPairing.targetToken]: {
					blindingOrder: [STABLE_ID_PROPERTY_NAME],
					declaredTargetRuleList: editionPairing.citationTargetRuleList.map((oneRule) => ({ ...oneRule })),
				},
			},
		},
	],
});

// walkSourceAssertions — one assertion per 2022 node of a paired role: its raw target is its stableId with the prefix rewritten
const walkSourceAssertions = ({ sourceChannelPathByKey, sourceReader, xLog }, callback) => {
	void sourceChannelPathByKey; // a forgedGraph channel names no file
	sourceReader.readSourceNodes({ roleList: editionPairing.pairedRoleList }, (readError, nodeList) => {
		if (readError) {
			callback(`scd2022Bridging walkSourceAssertions: readSourceNodes: ${readError}`);
			return;
		}
		const editionNodeList = nodeList.filter((oneNode) => oneNode.stableId.startsWith(editionPairing.subjectStableIdPrefix));
		const foreignNodeList = nodeList.filter((oneNode) => !oneNode.stableId.startsWith(editionPairing.subjectStableIdPrefix));
		if (foreignNodeList.length > 0) {
			callback(`scd2022Bridging walkSourceAssertions: the source reader returned ${foreignNodeList.length} node(s) outside the prefix '${editionPairing.subjectStableIdPrefix}' (first: ${foreignNodeList[0].stableId}); the walk reads the SCD-2022 standard only — refused by name`);
			return;
		}
		const assertionList = editionNodeList.map((oneNode) => {
			const rawTarget = `${editionPairing.rawTargetPrefix}${oneNode.stableId.slice(editionPairing.subjectStableIdPrefix.length)}`;
			return {
				channelKey: CHANNEL_EDITION_ROW,
				subjectIdentity: { stableId: oneNode.stableId },
				rawTargetList: [{ sourceColumnName: STABLE_ID_PROPERTY_NAME, rawValue: rawTarget }],
				tupleFieldValues: { canonicalKey: rawTarget },
				sourcePredicate: editionPairing.sourcePredicate,
				sourceLabelByColumn: {},
				sourceNoteByColumn: {},
				carriedRecord: {},
				evidence: { subject: {}, assertion: {} },
				sourceLocator: { channelKey: CHANNEL_EDITION_ROW, stableId: oneNode.stableId, rowNumber: 0 },
			};
		});
		xLog.status(`[scd2022Bridging ${FACET_NAME}] walked ${editionNodeList.length} SCD-2022 row(s) of ${editionPairing.pairedRoleList.join(', ')}; each pairs with the ${editionPairing.targetToken} row of the same path (${editionPairing.sourcePredicate})`);
		callback('', { assertionList, channelReport: { [CHANNEL_EDITION_ROW]: { rowsRead: assertionList.length, assertionsYielded: assertionList.length, sentinelDropped: 0, malformedRows: 0, valueTierRows: 0 } } });
	});
};

const subjectStableIdFor = ({ subjectIdentityList, sourceReader, xLog }, callback) => {
	void sourceReader;
	const resolutionBySubjectKey = {};
	subjectIdentityList.forEach(({ subjectKey, subjectIdentity }) => {
		resolutionBySubjectKey[subjectKey] = { subjectStableId: subjectIdentity.stableId };
	});
	xLog.status(`[scd2022Bridging] subjectStableIdFor: identity over ${subjectIdentityList.length} subject(s)`);
	callback('', { resolutionBySubjectKey });
};

const bridgeHooksByFacetName = Object.freeze({ [FACET_NAME]: { walkSourceAssertions, subjectStableIdFor } });

module.exports = { standardBridging, bridgeHooksByFacetName };
