'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// dctermsIdentity.js — the identity rule of the DCMI Metadata Terms forge (odite P1b; README_identityRules.md). The source has NATIVE
// IRIs, so the CEDS pattern applies: a node's stableId IS its term IRI, verbatim, and termIri (the stableUriPropertyName) names it.
//   DmeStandardRoot  http://purl.org/dc/terms/            the namespace node, which the source itself describes
//   every term       http://purl.org/dc/terms/<local>     <local> is the rest of the subject IRI, never repaired
// The local name must match LOCAL_NAME_SOURCE (measured: ISO639-2 needs the hyphen). The functions are pure and do not throw: each
// returns { stableId, localName } or { problemText }, and the walk refuses once, at its boundary.

const NAMESPACE_IRI = 'http://purl.org/dc/terms/';
const LOCAL_NAME_SOURCE = '[A-Za-z][A-Za-z0-9-]*';
const LOCAL_NAME_PATTERN = new RegExp(`^${LOCAL_NAME_SOURCE}$`);
const STABLE_ID_PATTERN = Object.freeze({ pattern: `^http://purl\\.org/dc/terms/(${LOCAL_NAME_SOURCE})?$`, trimmed: true });

// termIdentityOf — the identity of one subject IRI of the source
const termIdentityOf = ({ subjectIri }) => {
	if (typeof subjectIri !== 'string' || !subjectIri.startsWith(NAMESPACE_IRI)) {
		return { problemText: `subject <${subjectIri}> is outside the native namespace ${NAMESPACE_IRI}; this forge mints only DCMI's own terms` };
	}
	const localName = subjectIri.slice(NAMESPACE_IRI.length);
	if (!LOCAL_NAME_PATTERN.test(localName)) {
		return { problemText: `subject <${subjectIri}> has local name ${JSON.stringify(localName)}, outside ${LOCAL_NAME_PATTERN}: refused, never repaired` };
	}
	return { stableId: subjectIri, localName };
};

const isNativeIri = (candidateIri) => typeof candidateIri === 'string' && candidateIri.startsWith(NAMESPACE_IRI);

module.exports = { NAMESPACE_IRI, ROOT_STABLE_ID: NAMESPACE_IRI, STABLE_ID_PATTERN, termIdentityOf, isNativeIri, moduleName };
