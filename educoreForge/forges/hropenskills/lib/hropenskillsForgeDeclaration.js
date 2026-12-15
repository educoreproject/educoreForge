'use strict';

// hropenskillsForgeDeclaration.js — H1 for the HR Open Skills Proficiency API forge bundle (2026-11-17): DATA only.
//
// NAMING: standardKey hropenskills, standardSource HROpenSkills, family HROpenSkills, stableIds hropenskills:…, labels Hropenskills….
// Its own family, not a JEDx release: JEDx is a different HR Open specification, so a JEDx filter must not return it.
//
// THE FORGE DOES NO BRIDGING (FBB-001). The Skills API's own terms, $refs and enum values are the forge's; nothing here names a hub,
// a card or a mapping, so mappingInstruction is empty. The document publishes no per-schema or per-property identifier, so
// nativeIdentifierPropertyName is null.

const path = require('path');
const { DME_ROLES, STANDARD_KIND, STANDARD_FAMILY } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const { MAPPING_INSTRUCTION_KEY_ORDER } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'forgeDeclarationContract'));
const { stableIdPatternFor } = require(path.join(__dirname, '..', '..', '..', 'lib', 'openapi-forge', 'openapiIdentity'));
const openapiProfile = require('./hropenskillsOpenapiProfile.json');

const STABLE_URI_PROPERTY_NAME = 'hropenskillsStableId';
const EMPTY_MAPPING_INSTRUCTION_VALUE_LIST = Object.freeze([Object.freeze({}), Object.freeze({}), Object.freeze([]), STABLE_URI_PROPERTY_NAME]);

const hropenskillsForgeDeclaration = Object.freeze({
	standardKey: 'hropenskills',
	standardSource: 'HROpenSkills', // equals parserDescriptor.ini standardName exactly (G-SOURCE)
	standardDisplayName: 'HR Open Skills Proficiency API 0.9 (HROpenSkills)',
	standardKind: STANDARD_KIND.DATA_STANDARD,
	standardFamily: STANDARD_FAMILY.HROPENSKILLS,
	releaseLabel: 'HROpenSkills',
	descriptionSource: "each schema's and each property's OpenAPI 'description', carried verbatim. OpenAPI 3.1 allows a description beside a $ref, and the document uses it (Competency.proficiencyLevel). Option sets and their values publish no description.",
	nativeIdentifierPropertyName: null,
	standardUsageTips: "The HR Open Skills Proficiency API (SkillsAPI, working-group release 0.9) is an OpenAPI 3.1 data model for competency statements about a target object (Job, Person, Position, Assessment, Framework, LearningProgram). Terminology follows HR Open Common: a Competency (knowledge, skill, ability, attitude or behavior, per typeCode) is identified by competencyIds (IdentifierType) and owned by taxonomyIds; its relatedCompetency.relationshipType says whether the statement is a requirement (required, desired, willTrain for a Job/Position) or an assertion of possession (held, demonstrated, assessed, calculated for a Person). A calculated statement carries evidenceTypeCodes (an option set of seven DRAFT recommended codes; other codes are allowed), confidenceScore and verificationSourceName. A CompetencyCollection may also carry competencyDefinitions: local copies of what each competency is (competencyStatement, codedNotation, framework references), following the DRAFT proposed HR Open Common CompetencyDefinitionType. Proficiency is a BaseScoreType level relative to a ProficiencyScale that owns ordered ProficiencyLevels; proficiencyLevelId points at one level by URI. CompetencyCollection is the response body; CompetencyReference is the embeddable pointer to one. A DmeClass is a schema of components.schemas (12 in snapshot 02); a DmeProperty is one property of one schema. A property whose value is another schema has a REFERENCES edge to that schema's class.",
	stableUriPropertyName: STABLE_URI_PROPERTY_NAME,
	stableIdPattern: stableIdPatternFor(openapiProfile),
	rootStableIdFrom: 'declared',
	rootStableId: openapiProfile.rootStableId,
	rootLabel: 'HropenskillsRoot',
	parserVersion: '1',
	// EMPTY: the forge makes no mapping claim (the eduapi form; order matters, the stringified object is a block byte).
	mappingInstruction: Object.freeze(MAPPING_INSTRUCTION_KEY_ORDER.reduce(
		(instruction, instructionPropertyName, propertyIndex) => ({ ...instruction, [instructionPropertyName]: EMPTY_MAPPING_INSTRUCTION_VALUE_LIST[propertyIndex] }),
		{},
	)),
	nonEmbeddableRoleList: Object.freeze([]),
	embedTextDeclaration: Object.freeze({
		embedTextLabel: 'HropenskillsEmbedText',
		textPropertyListByRole: Object.freeze({
			[DME_ROLES.CLASS]: Object.freeze(['name', 'description']),
			[DME_ROLES.PROPERTY]: Object.freeze(['name', 'description']),
			[DME_ROLES.OPTION_SET]: Object.freeze(['name']),
		}),
	}),
	additionalSourceInputList: Object.freeze([Object.freeze({ inputName: 'sourceLocation', relativePathFromSourcePath: 'standardSourceLocation' })]),
	compatibilityDeclarationList: Object.freeze([]),
});

module.exports = hropenskillsForgeDeclaration;
