'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// cedsHubIdentifierDerivation.js — F-9 (guardFixes Build 4): the CEDS hub's prompt-scan identifier list
// (lib/cedsHubIdentifierList.json, named by cedsHubBridging.promptIdentifierScan.identifierListPath) DERIVED from the forged CEDS
// graph, never kept by hand. The committed list is this module's output; test-cedsHubIdentifierList.js forges CEDS and refuses
// when the two differ, and tools/writeCedsHubIdentifierList.js rewrites it (and its per-plugin copies) when the forge changes.
//
//   deriveIdentifierListOrRefusal({ forgedNodeList, sourceIdFieldName, remodelTableByHubVersion }) → { identifierList } | { error }
//   compareIdentifierList({ committedIdentifierList, derivedIdentifierList }) → { missingList, extraList }
//
// WHAT COUNTS AS AN IDENTIFIER. Every forged node that carries the hub's declared source id field (cedsHubDeclaration
// sourceIdFieldName, 'cedsId') contributes, whatever its role, so a role the forge adds later is covered the day it is forged:
//   - the source id itself (C200245, P000505, OS002016, OV000361113285, and the forge-minted VT… of the vocabulary terms);
//   - the last segment of its stableId (after the last '/' or '#') when that segment holds a digit (the term IRI's NI000361113285 for an Option Value). A
//     segment with no digit is a vocabulary word (textFormat), not an identifier, and blinding it would refuse ordinary prose;
//   - every run of at least MINIMUM_BARE_DIGIT_RUN_LENGTH digits inside those, standing alone ("see CEDS 200386"). Six is the
//     shortest digit run any CEDS 14 identifier has (measured: C, P and OS carry six, OV and NI twelve); a shorter run would
//     refuse years and counts.
// The hub's remodel tables add the retired property ids they still name (P001070 … P001075 for CEDS 14), so an id CEDS dropped
// but the hub still maps is blinded too. The HubReference cards add nothing: measured on the in-memory hub (117,840 cards),
// every identifier-shaped token they carry is a forged id, except valueNotation, which is a published option code, not an id.
//
// The list content is NOT inside any declarationDigest (only its path is) and not inside any decision block: it governs which
// prompts the judge may be sent, at judge time, and a frozen block does not record which list blinded it.
//
// PURE: no I/O. A source id that is not one alphanumeric token is refused by name: promptIdentifierScan matches list entries as
// whole tokens, so such an entry would silently never match.

const MINIMUM_BARE_DIGIT_RUN_LENGTH = 6;
const ALPHANUMERIC_TOKEN_REGEX = /^[A-Za-z0-9]+$/;
const DIGIT_RUN_REGEX = new RegExp(`[0-9]{${MINIMUM_BARE_DIGIT_RUN_LENGTH},}`, 'g');
const DIGIT_REGEX = /[0-9]/;

// valueListOf — a forged property is a list of values; a scalar is read as a list of one
const valueListOf = (propertyValue) => (Array.isArray(propertyValue) ? propertyValue : [propertyValue]);

// stableIdLastSegmentOf — the text after the last '/' or '#' of a term IRI (https://w3id.org/CEDStandards/terms/NI000361113285 →
// NI000361113285; a vocabulary term keyed on http://www.w3.org/1999/02/22-rdf-syntax-ns#Property → Property)
const stableIdLastSegmentOf = (stableId) => String(stableId).split(/[/#]/).pop();

// identifierFormsOf — the token and each of its long digit runs
const identifierFormsOf = (identifierToken) => [identifierToken].concat(identifierToken.match(DIGIT_RUN_REGEX) || []);

const deriveIdentifierListOrRefusal = ({ forgedNodeList, sourceIdFieldName, remodelTableByHubVersion }) => {
	if (!Array.isArray(forgedNodeList) || forgedNodeList.length === 0) {
		return { error: `${moduleName}: REFUSED — forgedNodeList must be the forged CEDS node list (got ${Array.isArray(forgedNodeList) ? 'an empty list' : typeof forgedNodeList})` };
	}
	if (typeof sourceIdFieldName !== 'string' || sourceIdFieldName.length === 0) {
		return { error: `${moduleName}: REFUSED — sourceIdFieldName must be the hub declaration's source id field (got ${JSON.stringify(sourceIdFieldName)})` };
	}
	if (remodelTableByHubVersion === null || typeof remodelTableByHubVersion !== 'object' || Array.isArray(remodelTableByHubVersion)) {
		return { error: `${moduleName}: REFUSED — remodelTableByHubVersion must be the merged remodel tables, { hubVersionLabel: { retiredPropertyId: row } } (got ${JSON.stringify(remodelTableByHubVersion)})` };
	}
	const identifierTokenList = [];
	forgedNodeList.forEach((oneNode) => {
		const sourceIdValue = oneNode.properties[sourceIdFieldName];
		if (sourceIdValue === undefined) {
			return;
		}
		valueListOf(sourceIdValue).forEach((oneSourceId) => identifierTokenList.push({ identifierToken: String(oneSourceId), fromWhat: `${sourceIdFieldName} of ${oneNode.stableId}` }));
		const lastSegment = stableIdLastSegmentOf(oneNode.stableId);
		if (DIGIT_REGEX.test(lastSegment)) {
			identifierTokenList.push({ identifierToken: lastSegment, fromWhat: `the stableId ${oneNode.stableId}` });
		}
	});
	Object.keys(remodelTableByHubVersion).forEach((hubVersionLabel) => {
		Object.keys(remodelTableByHubVersion[hubVersionLabel]).forEach((retiredPropertyId) => identifierTokenList.push({ identifierToken: retiredPropertyId, fromWhat: `the remodel table ${hubVersionLabel}` }));
	});
	const malformedEntry = identifierTokenList.find((oneEntry) => !ALPHANUMERIC_TOKEN_REGEX.test(oneEntry.identifierToken));
	if (malformedEntry !== undefined) {
		return { error: `${moduleName}: REFUSED — ${malformedEntry.fromWhat} is ${JSON.stringify(malformedEntry.identifierToken)}, not one alphanumeric token; the prompt scan matches list entries as whole tokens, so it could never match` };
	}
	const identifierSet = new Set();
	identifierTokenList.forEach((oneEntry) => identifierFormsOf(oneEntry.identifierToken).forEach((oneForm) => identifierSet.add(oneForm)));
	return { identifierList: Array.from(identifierSet).sort() };
};

// compareIdentifierList — what the committed list lacks and what it holds that the derivation does not, each sorted
const compareIdentifierList = ({ committedIdentifierList, derivedIdentifierList }) => {
	const committedSet = new Set(committedIdentifierList);
	const derivedSet = new Set(derivedIdentifierList);
	return {
		missingList: derivedIdentifierList.filter((oneIdentifier) => !committedSet.has(oneIdentifier)).sort(),
		extraList: committedIdentifierList.filter((oneIdentifier) => !derivedSet.has(oneIdentifier)).sort(),
	};
};

module.exports = { MINIMUM_BARE_DIGIT_RUN_LENGTH, deriveIdentifierListOrRefusal, compareIdentifierList, moduleName };
