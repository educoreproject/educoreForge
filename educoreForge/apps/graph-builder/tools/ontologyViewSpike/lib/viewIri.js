'use strict';

// viewIri.js — the IRI of every individual in the RDF view (ontology forge Phase 1). PURE and synchronous: every function
// RETURNS { iri } or { error }, never throws.
//
// Published kinds come from the address scheme (lib/edc-uri/edcUri.js, CALLED, never edited):
//   elementIriFor({ sourceKey, standardVersion, stableId })  edcUri.mint kind 'element'. NEVER assertionIdentity.nodeIriFor:
//                                                            for CEDS that returns CEDS's own IRI unchanged (finding 4).
//   meaningIriFor(stableId)                                  the stored stableId, which must parse as kind 'meaning'
//   assertionIriFor(assertionId)                             the stored assertionId, which must parse as kind 'assertion'
//   judgeIriFor(judgeIdentity)                               edcUri.mint kind 'agentJudge'
//   decisionBlockIriFor(decisionBlockHash)                   edcUri.mint kind 'decisionSchemaBlock'
// View-only kinds (ruling D10: under urn:educore:view:, never published, no new public address kind):
//   hubViewIriFor({ hubName, version })                      urn:educore:view:hub/{hubName}/{version}
//   standardVersionViewIriFor({ sourceKey, version })        urn:educore:view:standardVersion/{sourceKey}/{version}
//   standardLayerViewIriFor({ stableId })                   urn:educore:view:standardLayer/{stableId} (ruling 2026-12-12)
//   graphClueViewIriFor({ stableId })                       urn:educore:view:graphClue/{stableId} (ruling 2026-12-12)
//       Each brace part is percent-encoded with encodeURIComponent, as every view-only part here; ontology 0.2's template says
//       'percent-encoded' without naming a rule, and the address scheme's segment rule spells ':' and '(' ')' differently.
//   judgmentViewIriFor({ judgeIri, judgedSubjectIri, meaningIri })
//       urn:educore:view:judgment/{sha256(judgeIri \n judgedSubjectIri \n meaningIri)}. The judged subject's IRI carries its
//       standard and version. THE RELATION IS NOT IN IT (D10): any other part is refused by name, so two bridges that say
//       different relations about one judged pair report ONE judgment, and the defect shows instead of being hidden.

const crypto = require('crypto');
const path = require('path');

const EDC_URI_PATH = path.join(__dirname, '..', '..', '..', '..', '..', 'lib', 'edc-uri', 'edcUri.js');
const edcUri = require(EDC_URI_PATH);

const VIEW_IRI_BASE = 'urn:educore:view:';
const JUDGMENT_PART_NAME_LIST = ['judgeIri', 'judgedSubjectIri', 'meaningIri'];

const isNonEmptyString = (candidate) => typeof candidate === 'string' && candidate.length > 0;
const segmentOf = (text) => encodeURIComponent(text);

const elementIriFor = ({ sourceKey, standardVersion, stableId } = {}) => {
	const minted = edcUri.mint({ kind: 'element', standardName: sourceKey, standardVersion, elementStableId: stableId });
	return minted.error ? { error: `viewIri: element ${JSON.stringify(stableId)} of ${sourceKey} ${standardVersion}: ${minted.error}` } : { iri: minted.uri };
};

const storedIriOfKind = (storedText, expectedKind) => {
	if (!isNonEmptyString(storedText)) {
		return { error: `viewIri REFUSED: a stored ${expectedKind} IRI is absent` };
	}
	const parsed = edcUri.parse(storedText);
	if (parsed.error || parsed.kind !== expectedKind) {
		return { error: `viewIri REFUSED: ${JSON.stringify(storedText)} does not parse as address kind '${expectedKind}' (${parsed.error || `it is '${parsed.kind}'`})` };
	}
	return { iri: storedText };
};

const meaningIriFor = (stableId) => storedIriOfKind(stableId, 'meaning');
const assertionIriFor = (assertionId) => storedIriOfKind(assertionId, 'assertion');

const judgeIriFor = (judgeIdentity) => {
	const minted = edcUri.mint({ kind: 'agentJudge', judgeIdentity });
	return minted.error ? { error: `viewIri: judge ${JSON.stringify(judgeIdentity)}: ${minted.error}` } : { iri: minted.uri };
};

const decisionBlockIriFor = (decisionBlockHash) => {
	const minted = edcUri.mint({ kind: 'decisionSchemaBlock', decisionBlockHash });
	return minted.error ? { error: `viewIri: decision block ${JSON.stringify(decisionBlockHash)}: ${minted.error}` } : { iri: minted.uri };
};

const viewIriOf = (viewKindName, partTextList) => {
	const absentIndex = partTextList.findIndex((partText) => !isNonEmptyString(partText));
	if (absentIndex !== -1) {
		return { error: `viewIri REFUSED: ${viewKindName} part ${absentIndex + 1} is absent (${JSON.stringify(partTextList)}); no part is ever defaulted` };
	}
	return { iri: `${VIEW_IRI_BASE}${viewKindName}/${partTextList.map(segmentOf).join('/')}` };
};

const hubViewIriFor = ({ hubName, version } = {}) => viewIriOf('hub', [hubName, version]);
const standardVersionViewIriFor = ({ sourceKey, version } = {}) => viewIriOf('standardVersion', [sourceKey, version]);
const standardLayerViewIriFor = ({ stableId } = {}) => viewIriOf('standardLayer', [stableId]);
const graphClueViewIriFor = ({ stableId } = {}) => viewIriOf('graphClue', [stableId]);

const judgmentViewIriFor = (partByName = {}) => {
	const strayPartName = Object.keys(partByName).find((onePartName) => JUDGMENT_PART_NAME_LIST.indexOf(onePartName) === -1);
	if (strayPartName !== undefined) {
		return { error: `viewIri REFUSED: a judgment's address has no part '${strayPartName}' (D10: judge, judged subject, meaning; the relation is not in it)` };
	}
	const partTextList = JUDGMENT_PART_NAME_LIST.map((onePartName) => partByName[onePartName]);
	if (!partTextList.every(isNonEmptyString)) {
		return { error: `viewIri REFUSED: a judgment needs ${JUDGMENT_PART_NAME_LIST.join(', ')}; got ${JSON.stringify(partByName)}` };
	}
	return viewIriOf('judgment', [crypto.createHash('sha256').update(partTextList.join('\n'), 'utf8').digest('hex')]);
};

module.exports = { elementIriFor, meaningIriFor, assertionIriFor, judgeIriFor, decisionBlockIriFor, hubViewIriFor, standardVersionViewIriFor, standardLayerViewIriFor, graphClueViewIriFor, judgmentViewIriFor, VIEW_IRI_BASE };
