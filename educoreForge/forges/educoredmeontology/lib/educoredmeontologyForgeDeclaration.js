'use strict';

// educoredmeontologyForgeDeclaration.js — H1 for the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3, 2026-12-12): DATA only.
//
// NAMING (the brief's rulings; the neighbours' forms): standardKey educoredmeontology, standardSource and family EDUcoreDmeOntology,
// label stem Educoredmeontology, root educoredmeontology:root, kind ontology (the ontology's own notation for edc:ontologyStandard).
// IDENTITY (D5, amended Phase 5b): an own term's stableId is its CURIE as written (edc:Meaning), a borrowed term's
// educoredmeontology:borrowed/<curie> with termCurie; never an http IRI; the full IRI is carried as termIri, the
// term's own identifier in the standard. So the stable-URI slot cannot be termIri (it holds the stableId): it is its own name.
// THE FORGE DOES NO BRIDGING (FBB-001): a statement to another vocabulary's IRI rides verbatim in crossRefs. mappingInstruction is empty.

const path = require('path');
const { STANDARD_KIND, STANDARD_FAMILY } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const { MAPPING_INSTRUCTION_KEY_ORDER } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'forgeDeclarationContract'));
const educoredmeontologyIdentity = require('./educoredmeontologyIdentity');

const STABLE_URI_PROPERTY_NAME = 'educoredmeontologyStableId';
const NATIVE_IDENTIFIER_PROPERTY_NAME = 'termIri';
const EMPTY_MAPPING_INSTRUCTION_VALUE_LIST = Object.freeze([Object.freeze({}), Object.freeze({}), Object.freeze([]), STABLE_URI_PROPERTY_NAME]);

const educoredmeontologyForgeDeclaration = Object.freeze({
	standardKey: 'educoredmeontology',
	standardSource: 'EDUcoreDmeOntology', // equals parserDescriptor.ini standardName exactly (G-SOURCE)
	standardDisplayName: 'EDUcore DME Ontology',
	standardKind: STANDARD_KIND.ONTOLOGY,
	standardFamily: STANDARD_FAMILY.EDUCOREDMEONTOLOGY,
	releaseLabel: 'EDUcoreDmeOntology',
	descriptionSource: 'skos:definition @en, the term\'s own definition. rdfs:comment @en is carried separately as comment, never merged.',
	nativeIdentifierPropertyName: NATIVE_IDENTIFIER_PROPERTY_NAME,
	standardUsageTips: "EDUcoreDmeOntology is EDUcore's own ontology of the DME graph (https://w3id.org/EDUcore/), forged from its two Turtle files: the ontology (classes, properties, concept schemes) and its SHACL shapes. An own term's stableId is its CURIE as written (edc:Meaning, edc:MeaningShape-inHub); a borrowed term's is educoredmeontology:borrowed/<its CURIE> (educoredmeontology:borrowed/skos:Concept), with the bare CURIE as termCurie; termIri is the full IRI; name is the local name; label is rdfs:label and description skos:definition. DmeClass: an owl:Class. DmeProperty: an OWL object, datatype or annotation property. DmeOptionSet: a skos:ConceptScheme, with its concepts as DmeOptionValue under it. DmeSupport: the two document headers, the SHACL shapes and SPARQL constraints, the prefix declaration, and the borrowed terms (skos:, owl:, sh: and other vocabularies' IRIs the files describe), which hang from their file's header. SUBCLASS_OF, SUBPROPERTY_OF and INVERSE_OF join terms; every other term-to-term statement is REFERENCES with locator = the predicate IRI. A statement to an IRI the files do not define rides verbatim in crossRefs { raw, locator }. graphLabelJson, graphPropertyJson, graphEdgeTypeJson and graphRoleValueJson (JSON arrays) say which graph labels, properties, edge types and role values a term stands for.",
	stableUriPropertyName: STABLE_URI_PROPERTY_NAME,
	stableIdPattern: educoredmeontologyIdentity.STABLE_ID_PATTERN,
	rootStableIdFrom: 'declared',
	rootStableId: educoredmeontologyIdentity.ROOT_STABLE_ID,
	rootLabel: 'EducoredmeontologyRoot',
	parserVersion: '1',
	// EMPTY: the forge makes no mapping claim (the framework contract's own ordered name list, by position)
	mappingInstruction: Object.freeze(MAPPING_INSTRUCTION_KEY_ORDER.reduce(
		(instruction, instructionPropertyName, propertyIndex) => ({ ...instruction, [instructionPropertyName]: EMPTY_MAPPING_INSTRUCTION_VALUE_LIST[propertyIndex] }),
		{},
	)),
	nonEmbeddableRoleList: Object.freeze([]),
	// embed-text lists (educoreOntologyForge Phase 5; the design authority's list, 2026-12-12): ALL the descriptive text the ontology
	// carries, never a label, name, address or code. skos:definition (description), rdfs:comment (comment), skos:scopeNote (scopeNote),
	// sh:message (shapeMessage) and the header's dcterms:description (documentDescription) are IN; the shapes' edc:proof and edc:statesRule
	// are OUT (statesRule is mostly bare rule numbers in 0.4). Each (role, property) pair is carried by at least one node (the framework
	// refuses a phantom pair). Expected counts come from outside the forge: test/independentCount/embedTextCounts-0N.json (rdflib, 3ffea15d).
	embedTextDeclaration: Object.freeze({
		embedTextLabel: 'EducoredmeontologyEmbedText',
		textPropertyListByRole: Object.freeze({
			DmeClass: Object.freeze(['description', 'comment']),
			DmeProperty: Object.freeze(['description', 'comment']),
			DmeOptionSet: Object.freeze(['comment']),
			DmeOptionValue: Object.freeze(['description', 'scopeNote']),
			DmeSupport: Object.freeze(['comment', 'shapeMessage', 'documentDescription']),
		}),
	}),
	additionalSourceInputList: Object.freeze([]),
	// EMPTY, as the framework requires of a bundle outside MIGRATING_BUNDLE_LIST: the root carries no extra property, so the header
	// statements ride on the header DmeSupport nodes (reading task (b), PHASE3-report.md)
	compatibilityDeclarationList: Object.freeze([]),
});

module.exports = educoredmeontologyForgeDeclaration;
