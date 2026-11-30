'use strict';

// scdForgeDeclaration.js — H1 for the SCD forge bundle (odite P1, 2026-11-30): DATA only.
//
// NAMING: standardKey scd, standardSource SCD, family SCD, label stem Scd, root scd:root (odite P1 vocabulary move).
//
// THE FORGE DOES NO BRIDGING (FBB-001). Clause 8 gives each term an IRI, reusing other standards' IRIs where the meaning is the same
// (ceasn:competencyText, ceterms:ownedBy, ceds:P001469 …). The forge carries each IRI VERBATIM as termIri, with the Namespace cell as
// termNamespace, and Table 11 as namespace nodes the terms REFERENCE; it derives no CURIE and relates no term to another standard's node.
// The bridge does (P2), keyed on termIri.
// mappingInstruction is empty.

const path = require('path');
const { STANDARD_KIND, STANDARD_FAMILY } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const { MAPPING_INSTRUCTION_KEY_ORDER } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'forgeDeclarationContract'));
const scdIdentity = require('./scdIdentity');

const STABLE_URI_PROPERTY_NAME = 'scdStableId';
const EMPTY_MAPPING_INSTRUCTION_VALUE_LIST = Object.freeze([Object.freeze({}), Object.freeze({}), Object.freeze([]), STABLE_URI_PROPERTY_NAME]);

const scdForgeDeclaration = Object.freeze({
	standardKey: 'scd',
	standardSource: 'SCD', // equals parserDescriptor.ini standardName exactly (G-SOURCE)
	standardDisplayName: 'IEEE 1484.20.3 Shareable Competency Definitions (SCD), working draft',
	standardKind: STANDARD_KIND.DATA_STANDARD,
	standardFamily: STANDARD_FAMILY.SCD,
	releaseLabel: 'SCD',
	descriptionSource: "the Clause 5 Definition cell (Tables 1 to 9; 'The definitions in tables in 5.1 through 5.6 are normative'). The Clause 8 Description cell (for a reused term, the definition published at its IRI) is carried separately as termDescription, never merged.",
	// a term's own identifier in the standard is its Clause 8 IRI, carried verbatim (absent on the six id properties, which 8.1 says are not terms)
	nativeIdentifierPropertyName: 'termIri',
	standardUsageTips: "SCD is IEEE 1484.20.3 Shareable Competency Definitions, forged from the WORKING DRAFT (scd-staging 439f092f), not the 2022 published edition. A DmeClass is one of the six Clause 5 classes (CompetencyDefinition, CompetencyFramework, ResourceAssociation, Rubric, RubricCriterion, RubricCriterionLevel); a DmeProperty is one row of that class's property table, identified by class and alias, with the Definition as description and Range Includes, Ord. and Card. verbatim. Every term carries its Clause 8 IRI as termIri: where SCD reuses another standard's term (termNamespace ceasn, ceterms, ceds, dcterms, schema, dcat, adms) the IRI IS that standard's term, so the same termIri on two properties means the same term; each term node REFERENCES the DmeSupport namespace node (Table 11) its Namespace cell names. A definition that says 'See NOTE n' carries that NOTE verbatim as referencedNotes. The two DmeOptionSets are the ResourceAssociation associationType vocabulary (whose values are themselves property IRIs) and the Rubric method concept scheme.",
	stableUriPropertyName: STABLE_URI_PROPERTY_NAME,
	stableIdPattern: scdIdentity.STABLE_ID_PATTERN,
	rootStableIdFrom: 'declared',
	rootStableId: scdIdentity.ROOT_STABLE_ID,
	rootLabel: 'ScdRoot',
	parserVersion: '1',
	// EMPTY: the forge makes no mapping claim (the framework contract's own ordered name list, by position)
	mappingInstruction: Object.freeze(MAPPING_INSTRUCTION_KEY_ORDER.reduce(
		(instruction, instructionPropertyName, propertyIndex) => ({ ...instruction, [instructionPropertyName]: EMPTY_MAPPING_INSTRUCTION_VALUE_LIST[propertyIndex] }),
		{},
	)),
	nonEmbeddableRoleList: Object.freeze([]),
	// no text nodes in P1 (DESIGN Q-D): every node is embedded through its searchText alone, as the use-case forge is
	embedTextDeclaration: null,
	additionalSourceInputList: Object.freeze([]),
	// EMPTY, as the framework requires of a bundle outside MIGRATING_BUNDLE_LIST
	compatibilityDeclarationList: Object.freeze([]),
});

module.exports = scdForgeDeclaration;
