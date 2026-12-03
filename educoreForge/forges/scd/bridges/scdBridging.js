'use strict';

// scdBridging.js — the STANDARD half of every bridge from IEEE 1484.20.3 SCD (odite P2, WORKORDER-P2-scdBridges-120226, 2026-12-02;
// DEVLOG odite/P2/DEVLOG-P2.md; lib/bridge-framework/standardBridgingContract.js). The SCD forge relates nothing to any other standard
// (FBB-001): it carries each Clause 8 term's IRI and Namespace cell verbatim (termIri, termNamespace). Linking is this file's job, in
// two kinds.
//
// DECLARED (nothing judged). Where SCD's termIri IS another forged standard's term, SCD says so itself: it REUSES the term. Each such
// term becomes ONE DECLARED_CORRESPONDENCE edge to the exact BASE node of the reused standard, predicate owl:sameAs (DECOROUS_INKWELL
// ruling (b): SCD does not cite these terms, it uses them; the same IRI names the same property). Never a match edge: a declared bridge
// writes DECLARED_CORRESPONDENCE and nothing else (graphSeamRules.js, R6; rulings R-2, Q-T1). scdTermIriTargetForm.json says, per SCD
// namespace prefix, which pairing a reused term takes:
//   'hub'       ceterms -> CTDL, ceds -> CEDS: a declared pair with that hub, the raw target resolved by the hub's OWN
//               declaredTargetRuleList (ceterms:ownedBy; ceds:P001469 -> the CEDS term IRI). No hub file is touched.
//   'citation'  ceasn -> CTDL-ASN (no hub): the odite DR citation path (pairByCitationToken), the rule carried in the data file.
// ONE FACET PER TARGET, because the walk hook is not told which hub it pairs with: a ceterms term walked in the ceds pairing would be an
// orphan (the usecaseBridging.js precedent). The raw target is the termIri with its row's namespaceIri replaced by rawTargetPrefix; a
// termIri outside its row's namespaceIri is REFUSED by name, a local part naming no node is an ORPHAN in the frozen block (never a
// nearest match), and a termNamespace in neither map of the data file is REFUSED by name (never a silent skip).
//
// JUDGED (facet ''). Every ScdProperty NOT linked by identity (scdJudgedSubjectIdList.json: the 92 properties minus the 10 reused
// terms the declared facets walk; test-scdBridging holds the two equal) is judged toward each hub, CASE's form
// (forges/case/bridges/caseBridging.js) with ONE departure: SCD has no DmeEmbedText nodes, and embedTextVote-v1 refuses a standard with
// none, so retrieval is cosineTopK-v1 over each property's own embedding (DECOROUS_INKWELL ruling (c); the PESC 260805 precedent).
// THE JUDGE'S VIEW (subjectRenderingAllowList; critique F9): SCD's own words only. EXCLUDED, never rendered: termIri, termNamespace and
// termDescription (the Clause 8 description, copied from the reused vocabulary), crossRefs, clauseRef, sourceTables, scdStableId,
// searchText. Measured 2026-12-02: no rendered SCD text names a hub identifier, and no judged subject's description equals a CEDS,
// CTDL or CTDL-ASN description.
//
// BORROWED (facet 'Borrowed'; odite P2b, WORKORDER-P2b-ctdlJudging-120326, TQ Q38; DECOROUS_INKWELL gate-1 ruling 2026-12-03). The
// terms SCD reuses by identity are judged for their meaning as well: a declared identity link does not exempt a row from judging
// (Annex B, P5: SCD's competencyStatement was 'same as' ceasn:competencyText and reached no hub card). THE RULE: a row is not judged
// to the hub whose own term it is, so the three ceterms:ownedBy rows are not subjects while the facet pairs with ctdl
// (scdBorrowedJudgedSubjectIdList.json, 7 rows; test-scdBridging (b) derives it from the rule). The hubs are data
// (scdHubPairing.json borrowedJudgedHubTokenList, CTDL only until the new CEDS hub). The facet is facet ''s judged form with its own
// scope list and subjectDiscriminator 'borrowed': without it, it and scdCtdlDerivedPlugin agree on hub, source and producer and
// would compose ONE relationship subject (bridgeCollisionRule.js; the pescldBridging.js precedent). Facet '' is untouched, so its 61
// judged edges cannot move.

const path = require('path');
const vocabularyLib = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const termIriTargetForm = require(path.join(__dirname, 'scdTermIriTargetForm.json'));
const hubPairing = require(path.join(__dirname, 'scdHubPairing.json'));

const { DME_ROLES } = vocabularyLib;

const CHANNEL_TERM_IRI = 'termIriReuseChannel';
const NODE_PROPERTY = Object.freeze({ termIri: 'termIri', termNamespace: 'termNamespace' });
// the SCD native term roles: every role the forge stamps a Clause 8 term on
const TERM_ROLE_LIST = Object.freeze([DME_ROLES.CLASS, DME_ROLES.PROPERTY, DME_ROLES.OPTION_SET, DME_ROLES.OPTION_VALUE]);
const HUB_PAIRING = 'hub';
const CITATION_PAIRING = 'citation';
const BORROWED_FACET_NAME = 'Borrowed';
// THE JUDGE'S VIEW, shared by both judged facets (critique F9; the exclusions are named in the header)
const JUDGED_SUBJECT_RENDERING_ALLOW_LIST = Object.freeze(['name', 'path', 'description', 'rangeIncludes', 'cardinality', 'ordinality', 'referencedNotes', 'scdAnnotation']);
const FACET_NAME_SUFFIX_BY_PAIRING_KIND = Object.freeze({ [HUB_PAIRING]: 'Reuse', [CITATION_PAIRING]: 'Citation' });

const mappingProvider = Object.freeze({
	url: 'https://opensource.ieee.org/ltsc/scd-staging',
	verifiedBy: {
		sessionName: 'SPRIGHTLY_OPERA',
		date: '2026-12-02',
		note: 'IEEE LTSC scd-staging, the working-draft repository of IEEE 1484.20.3 (HTTP 200 by curl on 2026-12-02). The assertions are read from the SCD forge snapshot 01 (scd-staging commit 439f092f, 2026-11-05): each Clause 8 term row\'s IRI cell, carried verbatim as termIri with its Namespace cell as termNamespace.',
	},
});

// declaredTemplate — the ONE declaration every declared facet shares (a hub pair or a citation); the pairing lives in the facet's pair row
const declaredTemplate = Object.freeze({
	standardKey: 'scd',
	pluginVersion: '1.0.0',
	producerKind: 'authored',
	matchBasis: 'declared',
	mappingProvider,
	sourceCuriePrefix: { prefix: 'scd', iri: 'https://purl.ieee.org/sa/scd/' },
	subjectCuriePrefix: 'scd',
	sourceChannelList: [
		{
			channelKey: CHANNEL_TERM_IRI,
			sourceKind: 'forgedGraph',
			tier: 'property',
			disposition: 'walk',
			absentTargetSentinelList: [''],
			channelPropertyList: [NODE_PROPERTY.termIri, NODE_PROPERTY.termNamespace],
			columnClassification: {
				subjectIdentityColumnList: [],
				tupleFieldColumnList: [NODE_PROPERTY.termIri],
				sourceLabelColumnList: [],
				carriedRecordColumnList: [],
				evidenceOnlyColumnList: [],
				consistencyCheckColumnList: [],
				ignoredColumnList: [NODE_PROPERTY.termNamespace],
			},
		},
	],
	subjectIdentity: { kind: 'forgedNode', property: 'stableId' },
	tupleFieldColumnMap: {
		canonicalKey: { column: NODE_PROPERTY.termIri, transform: 'identity' },
	},
	predicateSource: {
		kind: 'declaredPredicate',
		predicateList: [termIriTargetForm.sourcePredicate],
		assertedBy: {
			documentName: 'IEEE 1484.20.3 SCD working draft, scd-staging 439f092f (forges/scd/assets/standardSourceData/01/1484.20.3-2022.md)',
			citation: "Clause 8 (Tables 12 to 20) gives each SCD term an IRI; where that IRI is a term of another vocabulary (8.2), SCD reuses that term rather than defining its own. The standard names no predicate for the reuse; the predicate written on the edge is owl:sameAs, because the same IRI names the same property (DECOROUS_INKWELL ruling, odite P2, 2026-12-02).",
		},
	},
	evidenceColumnMap: { subject: [], assertion: [] },
	consistencyCheckColumnList: [],
	segmentNormalisationRuleList: [],
	classSideRemodelTable: [],
	evidenceHooksDeclared: { nominate: false, walkEvidence: false, globalGuidance: false },
	compatibilityDeclarationList: [],
});

const judgedTemplate = Object.freeze({
	standardKey: 'scd',
	pluginVersion: '1.0.0',
	producerKind: 'inferred',
	matchBasis: 'derived',
	sourceCuriePrefix: { prefix: 'scd', iri: 'https://purl.ieee.org/sa/scd/' },
	subjectCuriePrefix: 'scd',
	// EMPTY: nothing is walked; a derived producer opens no file
	sourceChannelList: [],
	subjectIdentity: { kind: 'forgedNode', property: 'stableId' },
	subjectSource: { kind: 'graphLabel', label: 'ScdProperty', scopeStableIdListPath: 'bridges/scdJudgedSubjectIdList.json' },
	judgePromptVariant: 'derivedJudgeSlot',
	choiceQuestionFormName: 'matchingInstructionsState',
	predicateSource: { kind: 'judge', predicateRule: 'judgeSlot-v1' },
	mappingTool: { name: 'educoreForge bridge-framework derived', version: '1.0.0' },
	evidenceColumnMap: { subject: [], assertion: [] },
	consistencyCheckColumnList: [],
	segmentNormalisationRuleList: [],
	classSideRemodelTable: [],
	blockRecordsJudgeConfig: true,
	evidenceHooksDeclared: { nominate: false, walkEvidence: false, globalGuidance: false },
	compatibilityDeclarationList: [],
});

// the BORROWED facet's declaration: facet ''s, with its own subjects and its own relationship subject (never edits judgedTemplate)
const borrowedJudgedTemplate = Object.freeze({
	...judgedTemplate,
	subjectDiscriminator: 'borrowed',
	subjectSource: { kind: 'graphLabel', label: 'ScdProperty', scopeStableIdListPath: 'bridges/scdBorrowedJudgedSubjectIdList.json' },
});

// CASE's judged pair row but for retrieval: cosineTopK-v1 over the property's own vector (SCD has no text nodes), k 40 as CASE's pool
const judgedPairRow = Object.freeze({
	candidateRetrieval: { method: 'cosineTopK-v1', k: 40, floor: 0.3 },
	candidateRenderingAllowList: null,
	promptIdentifierScan: 'fromHub',
	blindingOrder: { standardBlindingNameList: ['crossRefs'], pairedHubAnchors: 'union' },
	hubAnchorListLength: null,
	declaredTargetRuleList: null,
	remodelTableRef: null,
	hubRemodelTableListLength: null,
});

const declaredHubPairRow = Object.freeze({
	candidateRetrieval: null,
	candidateRenderingAllowList: null,
	promptIdentifierScan: null,
	blindingOrder: [NODE_PROPERTY.termIri],
	hubAnchorListLength: null,
	declaredTargetRuleList: 'fromHub',
	remodelTableRef: null,
	hubRemodelTableListLength: null,
});

// the data file is refused BY NAME when the bundle loads if a reuse row names a pairing this file cannot compose: an unknown pairing
// kind, or a citation whose target carries no citation rule list (either would otherwise compose a half-formed facet, or throw unnamed)
const targetFormRefusalList = Object.keys(termIriTargetForm.reusedNamespaceByPrefix).sort().reduce((refusalList, namespacePrefix) => {
	const reuseRow = termIriTargetForm.reusedNamespaceByPrefix[namespacePrefix];
	if (FACET_NAME_SUFFIX_BY_PAIRING_KIND[reuseRow.pairingKind] === undefined) {
		return refusalList.concat(`namespace '${namespacePrefix}' names pairingKind '${reuseRow.pairingKind}'; the pairing kinds are ${Object.keys(FACET_NAME_SUFFIX_BY_PAIRING_KIND).map((oneKind) => `'${oneKind}'`).join(', ')}`);
	}
	if (reuseRow.pairingKind === CITATION_PAIRING && !Array.isArray((termIriTargetForm.citationTargetRuleListByTargetToken || {})[reuseRow.targetToken])) {
		return refusalList.concat(`namespace '${namespacePrefix}' is a citation of '${reuseRow.targetToken}', which has no rule list in citationTargetRuleListByTargetToken`);
	}
	return refusalList;
}, []);
if (targetFormRefusalList.length > 0) {
	throw new Error(`scdBridging: scdTermIriTargetForm.json REFUSED: ${targetFormRefusalList.join('; ')}`);
}

const citationRowFor = (targetToken) => ({
	blindingOrder: [NODE_PROPERTY.termIri],
	declaredTargetRuleList: termIriTargetForm.citationTargetRuleListByTargetToken[targetToken].map((oneRule) => ({ ...oneRule })),
});

const capitalised = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;

// one declared facet per (pairing kind, target token) the data file names, in a stable order
const DECLARED_FACET_ROW_LIST = Object.freeze(Object.values(termIriTargetForm.reusedNamespaceByPrefix)
	.map((oneRow) => `${oneRow.pairingKind}\t${oneRow.targetToken}`)
	.filter((oneText, index, list) => list.indexOf(oneText) === index)
	.sort()
	.map((oneText) => {
		const [pairingKind, targetToken] = oneText.split('\t');
		return Object.freeze({ facetName: `${capitalised(targetToken)}${FACET_NAME_SUFFIX_BY_PAIRING_KIND[pairingKind]}`, pairingKind, targetToken });
	}));

const declaredFacetFor = (facetRow) => ({
	facetName: facetRow.facetName,
	declarationTemplate: declaredTemplate,
	subjectRenderingAllowList: null,
	...(facetRow.pairingKind === HUB_PAIRING ? { pairByHubToken: { [facetRow.targetToken]: declaredHubPairRow } } : { pairByHubToken: {}, pairByCitationToken: { [facetRow.targetToken]: citationRowFor(facetRow.targetToken) } }),
});

const standardBridging = Object.freeze({
	standardKey: 'scd',
	bridgeNameStem: 'scd',
	facetList: [
		{
			facetName: '',
			declarationTemplate: judgedTemplate,
			subjectRenderingAllowList: JUDGED_SUBJECT_RENDERING_ALLOW_LIST,
			pairByHubToken: Object.freeze(Object.fromEntries(hubPairing.judgedHubTokenList.map((hubToken) => [hubToken, judgedPairRow]))),
		},
		{
			facetName: BORROWED_FACET_NAME,
			declarationTemplate: borrowedJudgedTemplate,
			subjectRenderingAllowList: JUDGED_SUBJECT_RENDERING_ALLOW_LIST,
			pairByHubToken: Object.freeze(Object.fromEntries(hubPairing.borrowedJudgedHubTokenList.map((hubToken) => [hubToken, judgedPairRow]))),
		},
	].concat(DECLARED_FACET_ROW_LIST.map(declaredFacetFor)),
});

// rawTargetFor — the term's raw target in the form its target's rule reads, or { error } naming what is wrong
const rawTargetFor = ({ oneNode, reuseRow }) => {
	const termIri = oneNode.properties[NODE_PROPERTY.termIri];
	if (typeof termIri !== 'string' || !termIri.startsWith(reuseRow.namespaceIri) || termIri.length === reuseRow.namespaceIri.length) {
		return { error: `scdBridging: node '${oneNode.stableId}' termNamespace '${oneNode.properties[NODE_PROPERTY.termNamespace]}' carries termIri ${JSON.stringify(termIri)}, which is not a term under that namespace's IRI ${reuseRow.namespaceIri} (scdTermIriTargetForm.json) — refused by name` };
	}
	return { rawTarget: `${reuseRow.rawTargetPrefix}${termIri.slice(reuseRow.namespaceIri.length)}` };
};

// walkSourceAssertionsFor — the walk of ONE declared facet: one assertion per term whose namespace row names this facet's target
const walkSourceAssertionsFor = ({ pairingKind, targetToken }) => ({ sourceChannelPathByKey, sourceReader, xLog }, callback) => {
	void sourceChannelPathByKey; // a forgedGraph channel names no file
	sourceReader.readSourceNodes({ roleList: TERM_ROLE_LIST }, (readError, nodeList) => {
		if (readError) {
			callback(`scdBridging walkSourceAssertions: readSourceNodes: ${readError}`);
			return;
		}
		const termNodeList = nodeList.filter((oneNode) => oneNode.properties[NODE_PROPERTY.termNamespace] !== undefined && oneNode.properties[NODE_PROPERTY.termNamespace] !== null);
		const unmappedNodeList = termNodeList.filter((oneNode) => termIriTargetForm.reusedNamespaceByPrefix[oneNode.properties[NODE_PROPERTY.termNamespace]] === undefined && termIriTargetForm.notWalkedNamespaceByPrefix[oneNode.properties[NODE_PROPERTY.termNamespace]] === undefined);
		if (unmappedNodeList.length > 0) {
			callback(`scdBridging walkSourceAssertions: ${unmappedNodeList.length} SCD term(s) name a namespace scdTermIriTargetForm.json lists in neither reusedNamespaceByPrefix nor notWalkedNamespaceByPrefix: ${unmappedNodeList.map((oneNode) => `${oneNode.stableId} (${oneNode.properties[NODE_PROPERTY.termNamespace]})`).join(', ')}. Name each namespace in one map: a reused forged standard's in reusedNamespaceByPrefix (its pairing, target token, namespace IRI and raw target prefix), any other in notWalkedNamespaceByPrefix with the reason`);
			return;
		}
		const walkedNodeList = termNodeList.filter((oneNode) => {
			const reuseRow = termIriTargetForm.reusedNamespaceByPrefix[oneNode.properties[NODE_PROPERTY.termNamespace]];
			return reuseRow !== undefined && reuseRow.pairingKind === pairingKind && reuseRow.targetToken === targetToken;
		});
		const assertionList = [];
		let refusal = null;
		walkedNodeList.forEach((oneNode) => {
			if (refusal !== null) {
				return;
			}
			const target = rawTargetFor({ oneNode, reuseRow: termIriTargetForm.reusedNamespaceByPrefix[oneNode.properties[NODE_PROPERTY.termNamespace]] });
			if (target.error) {
				refusal = target.error;
				return;
			}
			assertionList.push({
				channelKey: CHANNEL_TERM_IRI,
				subjectIdentity: { stableId: oneNode.stableId },
				rawTargetList: [{ sourceColumnName: NODE_PROPERTY.termIri, rawValue: target.rawTarget }],
				tupleFieldValues: { canonicalKey: target.rawTarget },
				sourcePredicate: termIriTargetForm.sourcePredicate,
				sourceLabelByColumn: {},
				sourceNoteByColumn: {},
				carriedRecord: {},
				evidence: { subject: {}, assertion: {} },
				sourceLocator: { channelKey: CHANNEL_TERM_IRI, stableId: oneNode.stableId, rowNumber: 0 },
			});
		});
		if (refusal !== null) {
			callback(refusal);
			return;
		}
		const notWalkedCount = termNodeList.filter((oneNode) => termIriTargetForm.notWalkedNamespaceByPrefix[oneNode.properties[NODE_PROPERTY.termNamespace]] !== undefined).length;
		xLog.status(`[scdBridging ${pairingKind} ${targetToken}] walked ${termNodeList.length} SCD term(s) carrying a namespace; ${assertionList.length} reuse a ${targetToken} term; ${notWalkedCount} sit in a namespace not walked (scdTermIriTargetForm.json notWalkedNamespaceByPrefix)`);
		callback('', { assertionList, channelReport: { [CHANNEL_TERM_IRI]: { rowsRead: assertionList.length, assertionsYielded: assertionList.length, sentinelDropped: 0, malformedRows: 0, valueTierRows: 0 } } });
	});
};

const subjectStableIdFor = ({ subjectIdentityList, sourceReader, xLog }, callback) => {
	void sourceReader;
	const resolutionBySubjectKey = {};
	subjectIdentityList.forEach(({ subjectKey, subjectIdentity }) => {
		resolutionBySubjectKey[subjectKey] = { subjectStableId: subjectIdentity.stableId };
	});
	xLog.status(`[scdBridging] subjectStableIdFor: identity over ${subjectIdentityList.length} subject(s)`);
	callback('', { resolutionBySubjectKey });
};

// NO HOOKS on the judged facets ('' and Borrowed): both mandatory hooks are FORBIDDEN on a derived basis (the Ed-Fi form)
const bridgeHooksByFacetName = DECLARED_FACET_ROW_LIST.reduce(
	(byFacetName, facetRow) => ({ ...byFacetName, [facetRow.facetName]: { walkSourceAssertions: walkSourceAssertionsFor({ pairingKind: facetRow.pairingKind, targetToken: facetRow.targetToken }), subjectStableIdFor } }),
	{ '': {}, [BORROWED_FACET_NAME]: {} },
);

module.exports = { standardBridging, bridgeHooksByFacetName };
