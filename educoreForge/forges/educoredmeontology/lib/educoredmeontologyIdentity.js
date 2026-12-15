'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// educoredmeontologyIdentity.js — the identity rule of the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3; README_identityRules.md).
//
// A term IN THE ONTOLOGY'S OWN NAMESPACE has its CURIE AS WRITTEN as its stableId (work order D5, finding 5): edc:Meaning,
// edc:MeaningShape-inHub. A BORROWED term (any other vocabulary's IRI the files describe: skos:, dcterms:, prov: ...) has the stableId
// educoredmeontology:borrowed/<its CURIE> (JOCULAR_EASEL 2026-12-12, amending D5, Phase 5b), and its bare CURIE rides as termCurie.
// WHY: another standard may store the same bare CURIE as a stableId of its own (one did: 19 skos: ids), and a graph holding both merged
// eight of the ontology's borrowed nodes onto that standard's. The rule is by NAMESPACE, never by which ids happened to collide. The
// scope shares the root's token, so it passes the SSSOM subject rule (lib/edc-uri/subjectCurie.js: the prefix before the FIRST ':'
// must be a plain name; the withdrawn form 'EDUcoreDmeOntology/borrowed/skos:Concept' failed it, measured in p5b/step1).
// No stableId is an http IRI; the full IRI rides as termIri. The CURIE is made from the snapshot's OWN @prefix declarations (the
// reader's iriByPrefix), so an IRI no declared prefix covers is REFUSED by name, never guessed, and an IRI two prefixes cover is refused
// as ambiguous.
//
// THE NAMING RULE (work order 4.4): the ontology's own terms sit directly under the EDUcore root, which also addresses elements,
// meanings, assertions and manifests. So a term in the ontology's own namespace may not take, as the first '/'-segment of its local
// name, a literal first segment the address scheme uses (read from lib/edc-uri/uriScheme.json at run time by the caller, never copied
// here), and may not take the standard's own name. A borrowed stableId never meets that rule: it is built from the fixed scope below
// and another vocabulary's CURIE, never from an own local name, so it cannot spell an own term's address.
//
// Every function is pure and does not throw: each returns its answer or { problemText }, and the walk refuses once, at its boundary.

const sourceProfile = require('./educoredmeontologySourceProfile.json');

// the root is not a term: a token of its own, as PESC_LD's pescld:root. The snapshot declares no prefix 'educoredmeontology:'; a term
// minted to this id would be refused by the kit as a duplicate stableId.
const ROOT_STABLE_ID = 'educoredmeontology:root';
// the borrowed scope: the root's token, then 'borrowed/' (never 'root/', so it is disjoint from the root and its text nodes)
const BORROWED_STABLE_ID_SCOPE = 'educoredmeontology:borrowed/';
const PREFIX_NAME_SOURCE = '[A-Za-z][A-Za-z0-9_-]*';
const LOCAL_NAME_SOURCE = '[A-Za-z][A-Za-z0-9_.-]*(/[A-Za-z][A-Za-z0-9_.-]*)*';
const LOCAL_NAME_PATTERN = new RegExp(`^${LOCAL_NAME_SOURCE}$`);
// a framework-minted text node (PLAN-forgeEmbedText R-ET-1): the root, then embedText/ and the sha256 of its text, 64 lower-case hex
const EMBED_TEXT_STABLE_ID_SOURCE = 'educoredmeontology:root/embedText/[0-9a-f]{64}';
const escapedForPattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// the own prefix is DATA (the profile's ownPrefixName; the walk refuses a snapshot binding it elsewhere), never assumed here. Absent, the
// stableId pattern cannot be written at all: refused when the module loads (the one throw here; the declaration requires this module)
if (typeof sourceProfile.ownPrefixName !== 'string' || !new RegExp(`^${PREFIX_NAME_SOURCE}$`).test(sourceProfile.ownPrefixName)) {
	throw new Error(`${moduleName} REFUSED: the source profile's ownPrefixName is ${JSON.stringify(sourceProfile.ownPrefixName)} — the identity rule writes own terms under it, and none is assumed (lib/educoredmeontologySourceProfile.json)`);
}
const OWN_TERM_STABLE_ID_SOURCE = `${escapedForPattern(sourceProfile.ownPrefixName)}:${LOCAL_NAME_SOURCE}`;
// a borrowed CURIE never takes the own prefix, nor an http-like one (it would read as an IRI)
const BORROWED_STABLE_ID_SOURCE = `${escapedForPattern(BORROWED_STABLE_ID_SCOPE)}(?!${escapedForPattern(sourceProfile.ownPrefixName)}:)(?![Hh][Tt][Tt][Pp][Ss]?:)${PREFIX_NAME_SOURCE}:${LOCAL_NAME_SOURCE}`;
const STABLE_ID_PATTERN = Object.freeze({ pattern: `^(${escapedForPattern(ROOT_STABLE_ID)}|${EMBED_TEXT_STABLE_ID_SOURCE}|${OWN_TERM_STABLE_ID_SOURCE}|${BORROWED_STABLE_ID_SOURCE})$`, trimmed: true });
// a CURIE that begins 'http' would read as an IRI (D5: no stableId starts with http)
const HTTP_LIKE_PREFIX_PATTERN = /^https?$/i;
const SEGMENT_SEPARATOR = '/';
const PLACEHOLDER_OPENING = '{';

// curieOf — the CURIE of one term IRI under the snapshot's prefixes: { curie, prefixName, localName } | { problemText }
const curieOf = ({ termIri, iriByPrefix }) => {
	if (typeof termIri !== 'string' || termIri.length === 0) {
		return { problemText: `the term IRI ${JSON.stringify(termIri)} is not an IRI` };
	}
	const candidateList = Object.keys(iriByPrefix)
		.filter((prefixName) => termIri.startsWith(iriByPrefix[prefixName]) && termIri.length > iriByPrefix[prefixName].length)
		.map((prefixName) => ({ prefixName, localName: termIri.slice(iriByPrefix[prefixName].length) }));
	if (candidateList.length === 0) {
		return { problemText: `<${termIri}> falls under no prefix the snapshot declares (${Object.keys(iriByPrefix).sort().join(', ')}): its CURIE cannot be written, and none is guessed` };
	}
	if (candidateList.length > 1) {
		return { problemText: `<${termIri}> falls under ${candidateList.length} declared prefixes (${candidateList.map((oneCandidate) => oneCandidate.prefixName).sort().join(', ')}): its CURIE is ambiguous, and none is chosen` };
	}
	const { prefixName, localName } = candidateList[0];
	if (HTTP_LIKE_PREFIX_PATTERN.test(prefixName)) {
		return { problemText: `<${termIri}> would be written with prefix '${prefixName}:', which reads as an IRI; a stableId never starts with http (D5)` };
	}
	if (!LOCAL_NAME_PATTERN.test(localName)) {
		return { problemText: `<${termIri}> has local name ${JSON.stringify(localName)} under '${prefixName}:', outside ${LOCAL_NAME_PATTERN}: refused, never repaired` };
	}
	return { curie: `${prefixName}:${localName}`, prefixName, localName };
};

// borrowedStableIdOf — a borrowed term's stableId from its CURIE: { stableId } | { problemText }. A term under the ontology's own prefix
// is never borrowed: the walk decides 'borrowed' by namespace, so this would mean the snapshot bound the own prefix elsewhere.
const borrowedStableIdOf = ({ curie, prefixName, ownPrefixName }) => {
	if (typeof ownPrefixName !== 'string' || ownPrefixName.length === 0) {
		return { problemText: `the ontology's own prefix is ${JSON.stringify(ownPrefixName)}: the borrowed rule needs it, and none is assumed` };
	}
	if (prefixName === ownPrefixName) {
		return { problemText: `the borrowed term ${curie} is written under the ontology's own prefix '${ownPrefixName}:': a term outside the own namespace may not take the own prefix` };
	}
	return { stableId: `${BORROWED_STABLE_ID_SCOPE}${curie}` };
};

// reservedFirstSegmentListOf — the literal first segments of the address scheme's templates (a placeholder segment reserves nothing)
const reservedFirstSegmentListOf = ({ uriScheme }) => {
	if (uriScheme === null || typeof uriScheme !== 'object' || !Array.isArray(uriScheme.kindList)) {
		return { problemText: 'the address scheme has no kindList: the naming rule cannot be read from it, and is not assumed' };
	}
	const segmentSet = uriScheme.kindList.reduce((soFar, oneKind) => {
		const firstSegment = String(oneKind.template).split(SEGMENT_SEPARATOR)[0];
		return firstSegment === '' || firstSegment.indexOf(PLACEHOLDER_OPENING) !== -1 ? soFar : soFar.add(firstSegment);
	}, new Set());
	if (segmentSet.size === 0) {
		return { problemText: 'the address scheme names no literal first segment: the naming rule would check nothing, so it refuses' };
	}
	return { reservedFirstSegmentList: Array.from(segmentSet).sort() };
};

// namingProblemOf — the naming rule for one term in the ontology's own namespace: problem text, or undefined
const namingProblemOf = ({ stableId, localName, reservedFirstSegmentList, standardSource }) => {
	const firstSegment = localName.split(SEGMENT_SEPARATOR)[0];
	if (reservedFirstSegmentList.indexOf(firstSegment) !== -1) {
		return `the term ${stableId} takes '${firstSegment}', a first segment the address scheme uses (lib/edc-uri/uriScheme.json: ${reservedFirstSegmentList.join(', ')}): a term may not take an address's name (work order 4.4)`;
	}
	if (firstSegment === standardSource) {
		return `the term ${stableId} takes the standard's own name '${standardSource}': a term and a standard may not share a name (work order 4.4)`;
	}
	return undefined;
};

// documentFirstSegmentOf — the first path segment of the ontology document's own address after the EDUcore base, READ from the
// ontology file's header (<…/EDUcore/ontologies/dme> gives 'ontologies'). A term may not take it (the design authority, 2026-12-12):
// uriScheme.json reserves 'ontologies' since ontologyAddresses-121526, but this reads the file's own header, so it also covers a document
// whose address the scheme does not declare (0.1's 'ontology').
const documentFirstSegmentOf = ({ headerSubjectIri, ownNamespaceIri }) => {
	if (typeof headerSubjectIri !== 'string' || !headerSubjectIri.startsWith(ownNamespaceIri)) {
		return { problemText: `the ontology document's address <${headerSubjectIri}> is not under <${ownNamespaceIri}>: the segment a term may not take cannot be read from it, and none is assumed` };
	}
	const documentFirstSegment = headerSubjectIri.slice(ownNamespaceIri.length).split(SEGMENT_SEPARATOR)[0];
	if (documentFirstSegment === '') {
		return { problemText: `the ontology document's address <${headerSubjectIri}> has no path segment after <${ownNamespaceIri}>` };
	}
	return { documentFirstSegment };
};

// documentSegmentProblemOf — a term (never a document header: the caller exempts those) whose first segment is the document's own
const documentSegmentProblemOf = ({ stableId, localName, documentFirstSegment, documentAddressIri }) => (localName.split(SEGMENT_SEPARATOR)[0] === documentFirstSegment
	? `the term ${stableId} takes '${documentFirstSegment}', the first segment of the ontology document's own address <${documentAddressIri}>: a term may not take an address's name (read from the document's own header)`
	: undefined);

module.exports = { ROOT_STABLE_ID, BORROWED_STABLE_ID_SCOPE, STABLE_ID_PATTERN, curieOf, borrowedStableIdOf, reservedFirstSegmentListOf, namingProblemOf, documentFirstSegmentOf, documentSegmentProblemOf, moduleName };
