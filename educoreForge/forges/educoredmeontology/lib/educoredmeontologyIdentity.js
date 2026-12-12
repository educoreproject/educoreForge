'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// educoredmeontologyIdentity.js — the identity rule of the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3; README_identityRules.md).
//
// A term's stableId is its CURIE AS WRITTEN (work order D5, finding 5): edc:Meaning, skos:Concept, edc:MeaningShape-inHub. It is never
// an http IRI; the full IRI rides as termIri. The CURIE is made from the snapshot's OWN @prefix declarations (the reader's iriByPrefix),
// so an IRI no declared prefix covers is REFUSED by name, never guessed, and an IRI two prefixes cover is refused as ambiguous.
//
// THE NAMING RULE (work order 4.4): the ontology's own terms sit directly under the EDUcore root, which also addresses elements,
// meanings, assertions and manifests. So a term in the ontology's own namespace may not take, as the first '/'-segment of its local
// name, a literal first segment the address scheme uses (read from lib/edc-uri/uriScheme.json at run time by the caller, never copied
// here), and may not take the standard's own name.
//
// Every function is pure and does not throw: each returns its answer or { problemText }, and the walk refuses once, at its boundary.

// the root is not a term: a token of its own, as PESC_LD's pescld:root. The snapshot declares no prefix 'educoredmeontology:'; a term
// minted to this id would be refused by the kit as a duplicate stableId.
const ROOT_STABLE_ID = 'educoredmeontology:root';
const PREFIX_NAME_SOURCE = '[A-Za-z][A-Za-z0-9_-]*';
const LOCAL_NAME_SOURCE = '[A-Za-z][A-Za-z0-9_.-]*(/[A-Za-z][A-Za-z0-9_.-]*)*';
const LOCAL_NAME_PATTERN = new RegExp(`^${LOCAL_NAME_SOURCE}$`);
// a framework-minted text node (PLAN-forgeEmbedText R-ET-1): the root, then embedText/ and the sha256 of its text, 64 lower-case hex
const EMBED_TEXT_STABLE_ID_SOURCE = 'educoredmeontology:root/embedText/[0-9a-f]{64}';
// the CURIE alternative never takes the root's own token as its prefix (the snapshot declares no 'educoredmeontology:' prefix): without
// that, educoredmeontology:root/embedText/<a hash that happens to start with a letter, of any length> would pass as a CURIE
const ROOT_TOKEN_PREFIX_SOURCE = 'educoredmeontology:';
const STABLE_ID_PATTERN = Object.freeze({ pattern: `^(educoredmeontology:root|${EMBED_TEXT_STABLE_ID_SOURCE}|(?!${ROOT_TOKEN_PREFIX_SOURCE})${PREFIX_NAME_SOURCE}:${LOCAL_NAME_SOURCE})$`, trimmed: true });
// a CURIE that begins 'http' would read as an IRI (D5: no stableId starts with http)
const HTTP_LIKE_PREFIX_PATTERN = /^https?$/i;
const SEGMENT_SEPARATOR = '/';
const PLACEHOLDER_OPENING = '{';

// curieOf — the stableId of one term IRI under the snapshot's prefixes: { stableId, prefixName, localName } | { problemText }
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
	return { stableId: `${prefixName}:${localName}`, prefixName, localName };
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
// the address scheme does not yet declare the document address as a kind, so reservedFirstSegmentListOf cannot see it.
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
	? `the term ${stableId} takes '${documentFirstSegment}', the first segment of the ontology document's own address <${documentAddressIri}>: a term may not take an address's name (the address scheme does not yet declare it; the forge holds the line)`
	: undefined);

module.exports = { ROOT_STABLE_ID, STABLE_ID_PATTERN, curieOf, reservedFirstSegmentListOf, namingProblemOf, documentFirstSegmentOf, documentSegmentProblemOf, moduleName };
