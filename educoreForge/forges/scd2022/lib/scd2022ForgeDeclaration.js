'use strict';

// scd2022ForgeDeclaration.js — the H1 declaration of the SCD 2022 edition forge (odite P1c). Rulings R1 to R3 (DECOROUS_INKWELL GO,
// 2026-12-05): its own bundle and reader; the family is SCD (an edition is a release of the one standard, ruling A5, the PESC
// precedent of one family, a distinct standardKey, _source and prefix per version); _source 'SCD-2022', prefix scd2022:, label stem
// Scd2022; nativeIdentifierPropertyName null, because this edition states no term IRI (it has no Clause 8).

const path = require('path');
const { STANDARD_KIND, STANDARD_FAMILY } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const { MAPPING_INSTRUCTION_KEY_ORDER } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'forgeDeclarationContract'));
const scd2022Identity = require('./scd2022Identity');

const STABLE_URI_PROPERTY_NAME = 'scd2022StableId';
const EMPTY_MAPPING_INSTRUCTION_VALUE_LIST = Object.freeze([Object.freeze({}), Object.freeze({}), Object.freeze([]), STABLE_URI_PROPERTY_NAME]);

const scd2022ForgeDeclaration = Object.freeze({
	standardKey: 'scd2022',
	standardSource: 'SCD-2022', // equals parserDescriptor.ini standardName exactly (G-SOURCE)
	standardDisplayName: 'IEEE 1484.20.3-2022 Shareable Competency Definitions (SCD), 2022 edition',
	standardKind: STANDARD_KIND.DATA_STANDARD,
	standardFamily: STANDARD_FAMILY.SCD,
	releaseLabel: 'SCD-2022',
	descriptionSource: "the Clause 5 Definition cell (Tables 1 to 9). This edition has no Clause 8, so no term carries an IRI or a second description.",
	nativeIdentifierPropertyName: null,
	standardUsageTips: "SCD-2022 is IEEE 1484.20.3-2022 Shareable Competency Definitions, the 2022 edition, forged from the community's open-source Markdown of it (scd-staging fbf2a0f6), not the IEEE PDF. The later working draft is the separate standard SCD (prefix scd:); each 2022 class, property, option set and option value is joined to the draft node it was revised as by a declared edc:revisedAs edge, and the draft properties with no 2022 counterpart are the draft's additions. A DmeClass is one of the six Clause 5 classes; a DmeProperty is one row of its class's property table, identified by class and alias, with the Definition as description and Range, Ord. and Card. verbatim. This edition states no term IRIs. A definition that says 'See NOTE n' carries that NOTE verbatim as referencedNotes. The two DmeOptionSets are the ResourceAssociation associationType vocabulary and the Rubric method concept scheme.",
	stableUriPropertyName: STABLE_URI_PROPERTY_NAME,
	stableIdPattern: scd2022Identity.STABLE_ID_PATTERN,
	rootStableIdFrom: 'declared',
	rootStableId: scd2022Identity.ROOT_STABLE_ID,
	rootLabel: 'Scd2022Root',
	parserVersion: '1',
	mappingInstruction: Object.freeze(MAPPING_INSTRUCTION_KEY_ORDER.reduce(
		(instruction, instructionPropertyName, propertyIndex) => ({ ...instruction, [instructionPropertyName]: EMPTY_MAPPING_INSTRUCTION_VALUE_LIST[propertyIndex] }),
		{},
	)),
	nonEmbeddableRoleList: Object.freeze([]),
	embedTextDeclaration: null,
	additionalSourceInputList: Object.freeze([]),
	compatibilityDeclarationList: Object.freeze([]),
});

module.exports = scd2022ForgeDeclaration;
