'use strict';

// dctermsForgeDeclaration.js — H1 for the DCMI Metadata Terms forge (odite P1b, 2026-12-03; DESIGN-dctermsForge-113026 §1): DATA only.
//
// NAMING: standardKey dcterms, standardSource DCTERMS, family DCTERMS, label stem Dcterms, root http://purl.org/dc/terms/.
// THE FORGE DOES NO BRIDGING (FBB-001). A statement to another vocabulary (rdfs:subPropertyOf a /elements/1.1/ term, rdfs:range
// rdfs:Literal, owl:equivalentProperty foaf:…) is carried verbatim in crossRefs; it is never turned into an edge to another standard.
// Other standards reach these nodes by their own bridges (SCD's DctermsCitation, forges/scd/bridges).
// mappingInstruction is empty.

const path = require('path');
const { STANDARD_KIND, STANDARD_FAMILY } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const { MAPPING_INSTRUCTION_KEY_ORDER } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'forgeDeclarationContract'));
const dctermsIdentity = require('./dctermsIdentity');

const STABLE_URI_PROPERTY_NAME = 'termIri';
const EMPTY_MAPPING_INSTRUCTION_VALUE_LIST = Object.freeze([Object.freeze({}), Object.freeze({}), Object.freeze([]), STABLE_URI_PROPERTY_NAME]);

const dctermsForgeDeclaration = Object.freeze({
	standardKey: 'dcterms',
	standardSource: 'DCTERMS', // equals parserDescriptor.ini standardName exactly (G-SOURCE)
	standardDisplayName: 'DCMI Metadata Terms (dcterms)',
	standardKind: STANDARD_KIND.DATA_STANDARD,
	standardFamily: STANDARD_FAMILY.DCTERMS,
	releaseLabel: 'DCTERMS',
	descriptionSource: "rdfs:comment @en, DCMI's 'Definition'. DCMI's 'Comment' (dcterms:description @en) is carried separately as usageNote, never merged.",
	// a term's own identifier in the standard is its IRI, which is also its stableId
	nativeIdentifierPropertyName: STABLE_URI_PROPERTY_NAME,
	standardUsageTips: "DCTERMS is the DCMI Metadata Terms namespace http://purl.org/dc/terms/ (release 2020-01-20), forged from DCMI's own N-Triples. Every node's stableId and termIri IS the term's IRI (for example http://purl.org/dc/terms/title); name is the local name (title), label is DCMI's rdfs:label (Title), description is the Definition and usageNote the Comment. DmeClass: an rdfs:Class (22; Agent is also an AgentClass, kept in rdfTypeList). DmeProperty: an rdf:Property (55). DmeSupport: a syntax encoding scheme (rdfs:Datatype, 12, label DctermsSyntaxEncodingScheme) or a vocabulary encoding scheme (dcam:VocabularyEncodingScheme, 9, label DctermsVocabularyEncodingScheme). Every term hangs from the root. SUBPROPERTY_OF and SUBCLASS_OF join dcterms terms; REFERENCES carries dcam:rangeIncludes and dcam:domainIncludes (locator = the predicate IRI). A statement whose object is another vocabulary's IRI (the legacy /elements/1.1/ terms, rdfs:Literal, dcmitype, foaf, RFC and ISO pages) rides verbatim in crossRefs { raw, locator }. Other standards that reuse a dcterms term (SCD) link to these nodes by DECLARED_CORRESPONDENCE owl:sameAs.",
	stableUriPropertyName: STABLE_URI_PROPERTY_NAME,
	stableIdPattern: dctermsIdentity.STABLE_ID_PATTERN,
	rootStableIdFrom: 'declared',
	rootStableId: dctermsIdentity.ROOT_STABLE_ID,
	rootLabel: 'DctermsRoot',
	parserVersion: '1',
	// EMPTY: the forge makes no mapping claim (the framework contract's own ordered name list, by position)
	mappingInstruction: Object.freeze(MAPPING_INSTRUCTION_KEY_ORDER.reduce(
		(instruction, instructionPropertyName, propertyIndex) => ({ ...instruction, [instructionPropertyName]: EMPTY_MAPPING_INSTRUCTION_VALUE_LIST[propertyIndex] }),
		{},
	)),
	nonEmbeddableRoleList: Object.freeze([]),
	// no text nodes: every node is embedded through its searchText alone, as the SCD and use-case forges are
	embedTextDeclaration: null,
	additionalSourceInputList: Object.freeze([]),
	// EMPTY, as the framework requires of a bundle outside MIGRATING_BUNDLE_LIST (so the root carries no extra property: README_identityRules)
	compatibilityDeclarationList: Object.freeze([]),
});

module.exports = dctermsForgeDeclaration;
