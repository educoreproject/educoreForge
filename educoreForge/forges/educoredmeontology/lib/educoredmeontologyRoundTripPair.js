'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// educoredmeontologyRoundTripPair.js — H4 for the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3). STATEMENT level: one statement per
// triple of the two Turtle files. A SOURCE-side canonicalizer and a GRAPH-side emitter held apart on purpose:
//   canonicalizeSource  reads both files through the shared reader (lib/turtle-reader: the ONE Turtle reader of the repo, proven triple for
//                       triple against rdflib in Phase 2, 928 and 482) and writes every triple as 'triple|<s> <p> <o>' in ONE canonical
//                       object form (an IRI as <iri>; a literal with its language tag or, always, its datatype). An RDF collection is ONE
//                       statement, 'triple|<s> <p> (<a> <b>)': it restates the head triple and every cell triple it consumed.
//   emitFromGraph       reads only the materialized graph and REBUILDS every triple from its OWN reading tables below (it imports
//                       nothing from the walk or the profile): rdf:type from rdfTypeList, literals from the carried properties, the
//                       list statements from the *Json lists, skos:inScheme from HAS_VALUE, the term-to-term IRIs from SUBCLASS_OF,
//                       SUBPROPERTY_OF, INVERSE_OF and REFERENCES (locator = predicate), every other IRI from crossRefs; triples are
//                       keyed by termIri (the full IRI), never by the CURIE stableId.
//
// NODES, NOT ONLY STATEMENTS. Beside the triples, every term is a 'structure' statement (role, parentId, the owner of its one owning
// edge), an 'identity' statement (name, path) and a 'file' statement (the file that states it); a borrowed term is also a 'curie' statement
// (its termCurie). The source side derives each from the Turtle with its OWN restatement of the role rules (READING_BY_TYPE_IRI below),
// of the CURIE rule (the snapshot's own prefixes) and of the borrowed rule (BORROWED_STABLE_ID_SCOPE below).
// Two graph nodes with one stableId, a property the round trip does not account for, wrong labels, another _source, a second root, a
// duplicated edge, an edge property its type does not declare and an edge with no reading are emission FAULTS.
//
// EXPLICITLY OMITTED: nothing. Every triple of both files is restated (the kindList is empty: an omission would be refused).

const fs = require('fs');
const path = require('path');
const turtleReader = require(path.join(__dirname, '..', '..', '..', 'lib', 'turtle-reader', 'turtle-reader'));
const educoredmeontologyForgeDeclaration = require('./educoredmeontologyForgeDeclaration');
const { universalMintPropertyNameListFor } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'contractGraphKit'));

const SOURCE_FILE_NAME_LIST = Object.freeze(['educoreOntology.ttl', 'educoreOntologyShapes.ttl']);
const OWN_NAMESPACE_IRI = 'https://w3id.org/EDUcore/';
const ROOT_ROLE = 'DmeStandardRoot';
const NOT_SOURCE_ROLE_LIST = Object.freeze(['DmeEmbedText', 'HubReference', 'HubDefinition']);
const IRI = Object.freeze({
	RDF_TYPE: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
	RDF_FIRST: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#first',
	RDF_REST: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#rest',
	RDF_NIL: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#nil',
	RDF_LANG_STRING: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#langString',
	XSD_STRING: 'http://www.w3.org/2001/XMLSchema#string',
	XSD_INTEGER: 'http://www.w3.org/2001/XMLSchema#integer',
	XSD_BOOLEAN: 'http://www.w3.org/2001/XMLSchema#boolean',
	XSD_DATE: 'http://www.w3.org/2001/XMLSchema#date',
	XSD_ANY_URI: 'http://www.w3.org/2001/XMLSchema#anyURI',
	OWL_ONTOLOGY: 'http://www.w3.org/2002/07/owl#Ontology',
	SKOS_IN_SCHEME: 'http://www.w3.org/2004/02/skos/core#inScheme',
	SH_PREFIX: 'http://www.w3.org/ns/shacl#prefix',
});

// THE INSTRUMENT'S OWN READINGS (restated, not imported from the walk or the profile)
const HEADER_READING = Object.freeze({ role: 'DmeSupport', perStandardLabel: 'EducoredmeontologyDocumentHeader' });
const BORROWED_READING = Object.freeze({ role: 'DmeSupport', perStandardLabel: 'EducoredmeontologyBorrowedTerm' });
const PREFIX_DECLARATION_READING = Object.freeze({ role: 'DmeSupport', perStandardLabel: 'EducoredmeontologyPrefixDeclaration' });
const CONCEPT_READING = Object.freeze({ role: 'DmeOptionValue', perStandardLabel: 'EducoredmeontologyConcept' });
const READING_BY_TYPE_IRI = Object.freeze({
	'http://www.w3.org/2002/07/owl#Class': Object.freeze({ role: 'DmeClass', perStandardLabel: 'EducoredmeontologyClass' }),
	'http://www.w3.org/2002/07/owl#ObjectProperty': Object.freeze({ role: 'DmeProperty', perStandardLabel: 'EducoredmeontologyObjectProperty' }),
	'http://www.w3.org/2002/07/owl#DatatypeProperty': Object.freeze({ role: 'DmeProperty', perStandardLabel: 'EducoredmeontologyDatatypeProperty' }),
	'http://www.w3.org/2002/07/owl#AnnotationProperty': Object.freeze({ role: 'DmeProperty', perStandardLabel: 'EducoredmeontologyAnnotationProperty' }),
	'http://www.w3.org/2004/02/skos/core#ConceptScheme': Object.freeze({ role: 'DmeOptionSet', perStandardLabel: 'EducoredmeontologyConceptScheme' }),
	'https://w3id.org/EDUcore/ClaimKind': CONCEPT_READING,
	'https://w3id.org/EDUcore/MeaningKind': CONCEPT_READING,
	'https://w3id.org/EDUcore/ProvenanceTier': CONCEPT_READING,
	'https://w3id.org/EDUcore/RegistrationStatus': CONCEPT_READING,
	'https://w3id.org/EDUcore/Relation': CONCEPT_READING,
	'https://w3id.org/EDUcore/StandardKind': CONCEPT_READING,
	'http://www.w3.org/ns/shacl#NodeShape': Object.freeze({ role: 'DmeSupport', perStandardLabel: 'EducoredmeontologyNodeShape' }),
	'http://www.w3.org/ns/shacl#PropertyShape': Object.freeze({ role: 'DmeSupport', perStandardLabel: 'EducoredmeontologyPropertyShape' }),
	'http://www.w3.org/ns/shacl#SPARQLConstraint': Object.freeze({ role: 'DmeSupport', perStandardLabel: 'EducoredmeontologySparqlConstraint' }),
});
const ROOT_OWNING_EDGE_TYPE_BY_ROLE = Object.freeze({ DmeClass: 'HAS_CLASS', DmeProperty: 'HAS_PROPERTY', DmeOptionSet: 'HAS_OPTION_SET', DmeSupport: 'HAS_SUPPORT' });
// each carried literal: its predicate and its object's datatype (or language); 'many' values are a sorted JSON array, one triple each
const LITERAL_READING_BY_PROPERTY_NAME = Object.freeze({
	label: { predicateIri: 'http://www.w3.org/2000/01/rdf-schema#label', languageTag: 'en' },
	comment: { predicateIri: 'http://www.w3.org/2000/01/rdf-schema#comment', languageTag: 'en' },
	description: { predicateIri: 'http://www.w3.org/2004/02/skos/core#definition', languageTag: 'en' },
	prefLabel: { predicateIri: 'http://www.w3.org/2004/02/skos/core#prefLabel', languageTag: 'en' },
	scopeNote: { predicateIri: 'http://www.w3.org/2004/02/skos/core#scopeNote', languageTag: 'en' },
	notation: { predicateIri: 'http://www.w3.org/2004/02/skos/core#notation', datatypeIri: IRI.XSD_STRING },
	graphLabelJson: { predicateIri: 'https://w3id.org/EDUcore/graphLabel', datatypeIri: IRI.XSD_STRING, isMany: true },
	graphEdgeTypeJson: { predicateIri: 'https://w3id.org/EDUcore/graphEdgeType', datatypeIri: IRI.XSD_STRING, isMany: true },
	graphPropertyJson: { predicateIri: 'https://w3id.org/EDUcore/graphProperty', datatypeIri: IRI.XSD_STRING, isMany: true },
	graphRoleValueJson: { predicateIri: 'https://w3id.org/EDUcore/graphRoleValue', datatypeIri: IRI.XSD_STRING, isMany: true },
	// ontology 0.4's view-rule annotations (snapshot 02; Phase 5): every one a plain literal, three of them stated more than once on a term
	graphStoredAs: { predicateIri: 'https://w3id.org/EDUcore/graphStoredAs', datatypeIri: IRI.XSD_STRING },
	graphPropertyOn: { predicateIri: 'https://w3id.org/EDUcore/graphPropertyOn', datatypeIri: IRI.XSD_STRING },
	graphPropertyOnEdgeType: { predicateIri: 'https://w3id.org/EDUcore/graphPropertyOnEdgeType', datatypeIri: IRI.XSD_STRING },
	graphSubjectEnd: { predicateIri: 'https://w3id.org/EDUcore/graphSubjectEnd', datatypeIri: IRI.XSD_STRING },
	graphEdgeEnd: { predicateIri: 'https://w3id.org/EDUcore/graphEdgeEnd', datatypeIri: IRI.XSD_STRING },
	graphOtherwise: { predicateIri: 'https://w3id.org/EDUcore/graphOtherwise', datatypeIri: IRI.XSD_STRING },
	graphDerivation: { predicateIri: 'https://w3id.org/EDUcore/graphDerivation', datatypeIri: IRI.XSD_STRING },
	graphNameProperty: { predicateIri: 'https://w3id.org/EDUcore/graphNameProperty', datatypeIri: IRI.XSD_STRING },
	graphIriProperty: { predicateIri: 'https://w3id.org/EDUcore/graphIriProperty', datatypeIri: IRI.XSD_STRING },
	graphJoinEdgeType: { predicateIri: 'https://w3id.org/EDUcore/graphJoinEdgeType', datatypeIri: IRI.XSD_STRING },
	graphEdgeTypePlaceholder: { predicateIri: 'https://w3id.org/EDUcore/graphEdgeTypePlaceholder', datatypeIri: IRI.XSD_STRING },
	graphStandardFrom: { predicateIri: 'https://w3id.org/EDUcore/graphStandardFrom', datatypeIri: IRI.XSD_STRING },
	graphOnEdgeTypeJson: { predicateIri: 'https://w3id.org/EDUcore/graphOnEdgeType', datatypeIri: IRI.XSD_STRING, isMany: true },
	graphDerivedFromEdgeTypeJson: { predicateIri: 'https://w3id.org/EDUcore/graphDerivedFromEdgeType', datatypeIri: IRI.XSD_STRING, isMany: true },
	addressKind: { predicateIri: 'https://w3id.org/EDUcore/addressKind', datatypeIri: IRI.XSD_STRING },
	addressPartJson: { predicateIri: 'https://w3id.org/EDUcore/addressPart', datatypeIri: IRI.XSD_STRING, isMany: true },
	viewAddressTemplate: { predicateIri: 'https://w3id.org/EDUcore/viewAddressTemplate', datatypeIri: IRI.XSD_STRING },
	viewAddressEncoding: { predicateIri: 'https://w3id.org/EDUcore/viewAddressEncoding', datatypeIri: IRI.XSD_STRING },
	viewAddressHashInput: { predicateIri: 'https://w3id.org/EDUcore/viewAddressHashInput', datatypeIri: IRI.XSD_STRING },
	statesRule: { predicateIri: 'https://w3id.org/EDUcore/statesRule', datatypeIri: IRI.XSD_STRING },
	proof: { predicateIri: 'https://w3id.org/EDUcore/proof', datatypeIri: IRI.XSD_STRING },
	versionInfo: { predicateIri: 'http://www.w3.org/2002/07/owl#versionInfo', datatypeIri: IRI.XSD_STRING },
	title: { predicateIri: 'http://purl.org/dc/terms/title', languageTag: 'en' },
	documentDescription: { predicateIri: 'http://purl.org/dc/terms/description', languageTag: 'en' },
	created: { predicateIri: 'http://purl.org/dc/terms/created', datatypeIri: IRI.XSD_DATE },
	preferredNamespacePrefix: { predicateIri: 'http://purl.org/vocab/vann/preferredNamespacePrefix', datatypeIri: IRI.XSD_STRING },
	preferredNamespaceUri: { predicateIri: 'http://purl.org/vocab/vann/preferredNamespaceUri', datatypeIri: IRI.XSD_STRING },
	shapeMessage: { predicateIri: 'http://www.w3.org/ns/shacl#message', datatypeIri: IRI.XSD_STRING },
	sparqlSelect: { predicateIri: 'http://www.w3.org/ns/shacl#select', datatypeIri: IRI.XSD_STRING },
	prefixName: { predicateIri: IRI.SH_PREFIX, datatypeIri: IRI.XSD_STRING },
	namespaceIri: { predicateIri: 'http://www.w3.org/ns/shacl#namespace', datatypeIri: IRI.XSD_ANY_URI },
	minCount: { predicateIri: 'http://www.w3.org/ns/shacl#minCount', datatypeIri: IRI.XSD_INTEGER },
	maxCount: { predicateIri: 'http://www.w3.org/ns/shacl#maxCount', datatypeIri: IRI.XSD_INTEGER },
	deactivated: { predicateIri: 'http://www.w3.org/ns/shacl#deactivated', datatypeIri: IRI.XSD_BOOLEAN },
});
// each carried RDF collection: its predicate
const LIST_PREDICATE_IRI_BY_PROPERTY_NAME = Object.freeze({
	disjointUnionOfJson: 'http://www.w3.org/2002/07/owl#disjointUnionOf',
	shaclInJson: 'http://www.w3.org/ns/shacl#in',
	shaclOrJson: 'http://www.w3.org/ns/shacl#or',
	shaclXoneJson: 'http://www.w3.org/ns/shacl#xone',
	shaclPathJson: 'http://www.w3.org/ns/shacl#path',
});
// each native edge type that restates one triple
const PREDICATE_IRI_BY_TRIPLE_EDGE_TYPE = Object.freeze({
	SUBCLASS_OF: 'http://www.w3.org/2000/01/rdf-schema#subClassOf',
	SUBPROPERTY_OF: 'http://www.w3.org/2000/01/rdf-schema#subPropertyOf',
	INVERSE_OF: 'http://www.w3.org/2002/07/owl#inverseOf',
});
const REFERENCES_LOCATOR_LIST = Object.freeze([
	'http://www.w3.org/2000/01/rdf-schema#domain', 'http://www.w3.org/2000/01/rdf-schema#range', 'https://w3id.org/EDUcore/impliesClaimKind',
	'https://w3id.org/EDUcore/correspondsTo', 'http://www.w3.org/2002/07/owl#imports', 'http://www.w3.org/ns/shacl#class',
	'http://www.w3.org/ns/shacl#targetClass', 'http://www.w3.org/ns/shacl#targetSubjectsOf', 'http://www.w3.org/ns/shacl#property',
	'http://www.w3.org/ns/shacl#hasValue', 'http://www.w3.org/ns/shacl#not', 'http://www.w3.org/ns/shacl#declare',
	'http://www.w3.org/ns/shacl#prefixes', 'http://www.w3.org/ns/shacl#sparql', 'http://www.w3.org/ns/shacl#equals', 'http://www.w3.org/ns/shacl#path',
	'https://w3id.org/EDUcore/graphLiftedTo', // ontology 0.4 (snapshot 02)
]);
const STRUCTURAL_PROVENANCE_TIER = 'structural';
// THE BORROWED RULE, restated (Phase 5b, JOCULAR_EASEL 2026-12-12, amending D5): a subject outside the own namespace is the node
// educoredmeontology:borrowed/<its CURIE>, and its bare CURIE is the compared statement 'curie|<stableId>|<termCurie>'. An own term is
// its CURIE and carries no termCurie. So the subject is recovered from termIri, the CURIE from termCurie, never from the stableId.
const BORROWED_STABLE_ID_SCOPE = 'educoredmeontology:borrowed/';
const TERM_CURIE_PROPERTY_NAME = 'termCurie';
const RULED_PROPERTY_NAME_LIST = Object.freeze(['termIri', 'rdfTypeList', 'sourceFileName', 'crossRefs']);
const VECTOR_FIELD_PROPERTY_NAME_LIST = Object.freeze(['embedding', 'embeddingModelVersion', 'embeddingRef']);
const FRAMEWORK_FIELD_NAME_LIST = Object.freeze(universalMintPropertyNameListFor({ stableUriPropertyName: educoredmeontologyForgeDeclaration.stableUriPropertyName })
	.concat(['stableId', 'depth'], VECTOR_FIELD_PROPERTY_NAME_LIST));
const accountedPropertyNameSet = new Set(Object.keys(LITERAL_READING_BY_PROPERTY_NAME).concat(Object.keys(LIST_PREDICATE_IRI_BY_PROPERTY_NAME), [TERM_CURIE_PROPERTY_NAME], RULED_PROPERTY_NAME_LIST, FRAMEWORK_FIELD_NAME_LIST));
const FORGED_NODE_LABEL = 'ForgedNode';
const REPLAY_BLOCK_LABEL_LIST = Object.freeze(['StandardBase', 'StandardLayer']);
const BRIDGE_PAIR_LABEL_RE = new RegExp(require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'graph-contract')).BRIDGE_PAIR_LABEL_PATTERN_SOURCE);

// ONE canonical object text, used by both sides: an IRI as <iri>; a literal as "lexical" with @lang, or else ^^<datatype> always
const escapedLexical = (lexicalForm) => String(lexicalForm).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
const literalTextOf = ({ lexicalForm, datatypeIri, languageTag }) => (languageTag === undefined ? `"${escapedLexical(lexicalForm)}"^^<${datatypeIri}>` : `"${escapedLexical(lexicalForm)}"@${languageTag}`);
const listTextOf = (itemIriList) => `(${itemIriList.map((itemIri) => `<${itemIri}>`).join(' ')})`;
const tripleStatementOf = ({ subjectIri, predicateIri, objectText }) => `triple|<${subjectIri}> <${predicateIri}> ${objectText}`;
const structureStatementOf = ({ stableId, role, parentId, ownerStableId }) => `structure|${stableId}|${role}|parent=${parentId}|owner=${ownerStableId}`;
const identityStatementOf = ({ stableId, name, nodePath }) => `identity|${stableId}|name=${name}|path=${nodePath}`;
const fileStatementOf = ({ stableId, sourceFileName }) => `file|${stableId}|${sourceFileName}`;
const curieStatementOf = ({ stableId, termCurie }) => `curie|${stableId}|${termCurie}`;
// the instrument's stableId for a subject: an own term's CURIE, a borrowed term's scoped CURIE
const stableIdOfSubject = ({ subjectIri, curie }) => (subjectIri.startsWith(OWN_NAMESPACE_IRI) ? curie : `${BORROWED_STABLE_ID_SCOPE}${curie}`);

// the instrument's own reading of a subject's role: { reading } | { problemText }
const readingOf = ({ subjectIri, typeIriList, statesPrefixDeclaration }) => {
	if (typeIriList.indexOf(IRI.OWL_ONTOLOGY) !== -1) {
		return { reading: HEADER_READING, isHeader: true };
	}
	if (!subjectIri.startsWith(OWN_NAMESPACE_IRI)) {
		return { reading: BORROWED_READING, isBorrowed: true };
	}
	if (typeIriList.length === 0) {
		return statesPrefixDeclaration ? { reading: PREFIX_DECLARATION_READING } : { problemText: `<${subjectIri}> has no rdf:type and no sh:prefix` };
	}
	const decidingList = typeIriList.filter((typeIri) => READING_BY_TYPE_IRI[typeIri] !== undefined);
	return decidingList.length === 1 ? { reading: READING_BY_TYPE_IRI[decidingList[0]] } : { problemText: `<${subjectIri}> has ${decidingList.length} role-deciding types among ${JSON.stringify(typeIriList)}` };
};

// the instrument's own CURIE rule: the one declared prefix whose IRI the term IRI properly extends
const curieOf = ({ termIri, iriByPrefix }) => {
	const prefixNameList = Object.keys(iriByPrefix).filter((prefixName) => termIri.startsWith(iriByPrefix[prefixName]) && termIri.length > iriByPrefix[prefixName].length);
	return prefixNameList.length === 1 ? { curie: `${prefixNameList[0]}:${termIri.slice(iriByPrefix[prefixNameList[0]].length)}`, localName: termIri.slice(iriByPrefix[prefixNameList[0]].length) } : { problemText: `<${termIri}> falls under ${prefixNameList.length} declared prefixes` };
};

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ ruleModulePath } = {}) => {
		if (typeof ruleModulePath !== 'string' || ruleModulePath.length === 0) {
			throw new Error(`${moduleName} REFUSED: ruleModulePath is required (the omission declaration names the module that declares the omissions)`);
		}

		// -----------------------------------------------------------------
		// canonicalizeSource — the two Turtle files → Map<statementKey, statement>
		// -----------------------------------------------------------------
		const canonicalizeSource = ({ snapshotPath, verifiedFileList }, callback) => {
			const snapshotDirPath = fs.statSync(snapshotPath).isDirectory() ? snapshotPath : path.dirname(snapshotPath);
			const verifiedNameList = (verifiedFileList || []).map((oneEntry) => (typeof oneEntry === 'string' ? oneEntry : oneEntry.relativePath));
			const unverifiedFileName = SOURCE_FILE_NAME_LIST.find((fileName) => verifiedNameList.indexOf(fileName) === -1);
			if (unverifiedFileName !== undefined) {
				callback(`${moduleName}: the verified snapshot does not list ${unverifiedFileName}`);
				return;
			}
			const statements = new Map();
			const iriByPrefix = {};
			const subjectByIri = new Map();
			const headerIriByFileName = {};
			let tripleCount = 0;
			let listCellTripleCount = 0;
			for (let fileIndex = 0; fileIndex < SOURCE_FILE_NAME_LIST.length; fileIndex++) {
				const sourceFileName = SOURCE_FILE_NAME_LIST[fileIndex];
				const readResult = turtleReader.readTurtleText({ turtleText: fs.readFileSync(path.join(snapshotDirPath, sourceFileName), 'utf8'), sourceFileName });
				if (readResult.refusalText !== undefined) {
					callback(`${moduleName}: the shared reader refused ${sourceFileName}: ${readResult.refusalText}`);
					return;
				}
				Object.assign(iriByPrefix, readResult.iriByPrefix);
				tripleCount += readResult.tripleList.length;
				const cellByLabel = new Map();
				readResult.tripleList.filter((oneTriple) => oneTriple.subjectTerm.termKind === 'blankNode').forEach((oneTriple) => {
					const cell = cellByLabel.get(oneTriple.subjectTerm.blankNodeLabel) || { otherTripleList: [] };
					if (oneTriple.predicateIri === IRI.RDF_FIRST && cell.firstTerm === undefined) {
						cell.firstTerm = oneTriple.objectTerm;
					} else if (oneTriple.predicateIri === IRI.RDF_REST && cell.restTerm === undefined) {
						cell.restTerm = oneTriple.objectTerm;
					} else {
						cell.otherTripleList.push(oneTriple);
					}
					cellByLabel.set(oneTriple.subjectTerm.blankNodeLabel, cell);
				});
				const consumedLabelSet = new Set();
				// a collection, read from its head: the item texts, or a text naming why it is not one (it will match nothing and be LOST)
				const listObjectTextOf = (headLabel) => {
					const itemTextList = [];
					let cellLabel = headLabel;
					while (cellLabel !== null) {
						const cell = cellByLabel.get(cellLabel);
						if (cell === undefined || consumedLabelSet.has(cellLabel) || cell.firstTerm === undefined || cell.restTerm === undefined || cell.otherTripleList.length > 0 || cell.firstTerm.termKind !== 'iri') {
							return `_:notAList-${sourceFileName}-${cellLabel}`;
						}
						consumedLabelSet.add(cellLabel);
						listCellTripleCount += 2;
						itemTextList.push(`<${cell.firstTerm.iri}>`);
						cellLabel = cell.restTerm.termKind === 'iri' && cell.restTerm.iri === IRI.RDF_NIL ? null : cell.restTerm.termKind === 'blankNode' ? cell.restTerm.blankNodeLabel : `_:badRest`;
					}
					return `(${itemTextList.join(' ')})`;
				};
				readResult.tripleList.filter((oneTriple) => oneTriple.subjectTerm.termKind === 'iri').forEach((oneTriple) => {
					const subjectIri = oneTriple.subjectTerm.iri;
					const { objectTerm } = oneTriple;
					const objectText = objectTerm.termKind === 'iri' ? `<${objectTerm.iri}>` : objectTerm.termKind === 'literal' ? literalTextOf(objectTerm) : listObjectTextOf(objectTerm.blankNodeLabel);
					statements.set(tripleStatementOf({ subjectIri, predicateIri: oneTriple.predicateIri, objectText }), {});
					const subject = subjectByIri.get(subjectIri) || { sourceFileNameSet: new Set(), typeIriList: [], schemeIriList: [], statesPrefixDeclaration: false };
					subject.sourceFileNameSet.add(sourceFileName);
					if (oneTriple.predicateIri === IRI.RDF_TYPE && objectTerm.termKind === 'iri') {
						subject.typeIriList.push(objectTerm.iri);
						if (objectTerm.iri === IRI.OWL_ONTOLOGY) {
							headerIriByFileName[sourceFileName] = subjectIri;
						}
					}
					if (oneTriple.predicateIri === IRI.SKOS_IN_SCHEME && objectTerm.termKind === 'iri') {
						subject.schemeIriList.push(objectTerm.iri);
					}
					subject.statesPrefixDeclaration = subject.statesPrefixDeclaration || oneTriple.predicateIri === IRI.SH_PREFIX;
					subjectByIri.set(subjectIri, subject);
				});
				// a blank-node triple no collection consumed is stated as itself: the graph cannot restate it, so it is LOST
				readResult.tripleList.filter((oneTriple) => oneTriple.subjectTerm.termKind === 'blankNode' && !consumedLabelSet.has(oneTriple.subjectTerm.blankNodeLabel))
					.forEach((oneTriple) => statements.set(`triple|${turtleReader.nTriplesLineFor(oneTriple)}`, {}));
			}
			// every IRI subject: its structure, identity and file
			const subjectIriList = Array.from(subjectByIri.keys());
			for (let subjectIndex = 0; subjectIndex < subjectIriList.length; subjectIndex++) {
				const subjectIri = subjectIriList[subjectIndex];
				const subject = subjectByIri.get(subjectIri);
				const identity = curieOf({ termIri: subjectIri, iriByPrefix });
				const subjectReading = readingOf({ subjectIri, typeIriList: subject.typeIriList, statesPrefixDeclaration: subject.statesPrefixDeclaration });
				if (identity.problemText !== undefined || subjectReading.problemText !== undefined || subject.sourceFileNameSet.size !== 1) {
					callback(`${moduleName}: subject <${subjectIri}> cannot be read by this instrument: ${identity.problemText || subjectReading.problemText || `stated in ${subject.sourceFileNameSet.size} files`}`);
					return;
				}
				const sourceFileName = Array.from(subject.sourceFileNameSet)[0];
				let parentId = educoredmeontologyForgeDeclaration.rootStableId;
				if (subjectReading.reading === CONCEPT_READING) {
					const schemeIdentity = subject.schemeIriList.length === 1 ? curieOf({ termIri: subject.schemeIriList[0], iriByPrefix }) : { problemText: `${subject.schemeIriList.length} schemes` };
					parentId = schemeIdentity.curie === undefined ? `unreadable scheme (${schemeIdentity.problemText})` : stableIdOfSubject({ subjectIri: subject.schemeIriList[0], curie: schemeIdentity.curie });
				}
				if (subjectReading.isBorrowed) {
					const headerIdentity = headerIriByFileName[sourceFileName] === undefined ? { problemText: 'no header' } : curieOf({ termIri: headerIriByFileName[sourceFileName], iriByPrefix });
					parentId = headerIdentity.curie === undefined ? `unreadable header (${headerIdentity.problemText})` : stableIdOfSubject({ subjectIri: headerIriByFileName[sourceFileName], curie: headerIdentity.curie });
				}
				const subjectStableId = stableIdOfSubject({ subjectIri, curie: identity.curie });
				statements.set(structureStatementOf({ stableId: subjectStableId, role: subjectReading.reading.role, parentId, ownerStableId: parentId }), {});
				statements.set(identityStatementOf({ stableId: subjectStableId, name: identity.localName, nodePath: subjectStableId }), {});
				statements.set(fileStatementOf({ stableId: subjectStableId, sourceFileName }), {});
				if (subjectStableId !== identity.curie) {
					statements.set(curieStatementOf({ stableId: subjectStableId, termCurie: identity.curie }), {});
				}
			}
			callback('', { statements, stats: { tripleCount, listCellTripleCount, termCount: subjectByIri.size, statementCount: statements.size } });
		};

		// -----------------------------------------------------------------
		// emitFromGraph — the materialized graph → statements (never a source file)
		// -----------------------------------------------------------------
		const emitFromGraph = ({ reader }, callback) => {
			reader.readAll((readError, graph) => {
				if (readError) {
					callback(readError);
					return;
				}
				const faultList = [];
				const statements = new Map();
				const rootNodeList = graph.nodes.filter((oneNode) => oneNode.role === ROOT_ROLE);
				if (rootNodeList.length !== 1 || rootNodeList[0].stableId !== educoredmeontologyForgeDeclaration.rootStableId) {
					callback('', { fault: `the graph holds ${rootNodeList.length} ${ROOT_ROLE} node(s) (${rootNodeList.map((oneNode) => oneNode.stableId).join(', ')}): one standard has exactly one root, ${educoredmeontologyForgeDeclaration.rootStableId}` });
					return;
				}
				const rootStableId = rootNodeList[0].stableId;
				const sourceNodeList = graph.nodes.filter((oneNode) => oneNode.role !== ROOT_ROLE && NOT_SOURCE_ROLE_LIST.indexOf(oneNode.role) === -1);
				graph.nodes.reduce((countById, oneNode) => countById.set(oneNode.stableId, (countById.get(oneNode.stableId) || 0) + 1), new Map()).forEach((nodeCount, stableId) => {
					if (nodeCount > 1) {
						faultList.push(`the graph holds ${nodeCount} nodes with stableId '${stableId}': one term is one node`);
					}
				});
				const nodeByStableId = new Map(graph.nodes.map((oneNode) => [oneNode.stableId, oneNode]));
				graph.nodes.filter((oneNode) => NOT_SOURCE_ROLE_LIST.indexOf(oneNode.role) === -1 && oneNode.properties._source !== educoredmeontologyForgeDeclaration.standardSource)
					.forEach((oneNode) => faultList.push(`node '${oneNode.stableId}' carries _source ${JSON.stringify(oneNode.properties._source)}, not '${educoredmeontologyForgeDeclaration.standardSource}'`));
				const termIriOf = (oneNode) => oneNode.properties.termIri;

				// EDGES: each once (type, ends, locator); owning edges by child; the triple edges restated by full IRI
				const ownerStableIdListByChild = new Map();
				const edgeCountBySignature = new Map();
				graph.edges.forEach((oneEdge) => {
					const fromNode = nodeByStableId.get(oneEdge.fromStableId);
					const toNode = nodeByStableId.get(oneEdge.toStableId);
					if (fromNode === undefined || toNode === undefined) {
						faultList.push(`edge ${oneEdge.type} ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has an endpoint the read did not return`);
						return;
					}
					if (NOT_SOURCE_ROLE_LIST.indexOf(fromNode.role) !== -1 || NOT_SOURCE_ROLE_LIST.indexOf(toNode.role) !== -1) {
						return;
					}
					const edgeProperties = oneEdge.properties === undefined ? {} : oneEdge.properties;
					const edgeSignatureText = `${oneEdge.type}|${oneEdge.fromStableId}|${oneEdge.toStableId}|${edgeProperties.locator}`;
					edgeCountBySignature.set(edgeSignatureText, (edgeCountBySignature.get(edgeSignatureText) || 0) + 1);
					const isReferences = oneEdge.type === 'REFERENCES';
					const expectedEdgeProperties = isReferences ? { provenanceTier: STRUCTURAL_PROVENANCE_TIER, locator: edgeProperties.locator } : { provenanceTier: STRUCTURAL_PROVENANCE_TIER };
					const departingName = Object.keys(edgeProperties).concat(Object.keys(expectedEdgeProperties)).find((propertyName) => edgeProperties[propertyName] !== expectedEdgeProperties[propertyName]);
					if (departingName !== undefined) {
						faultList.push(`edge ${oneEdge.type} ${oneEdge.fromStableId} -> ${oneEdge.toStableId} carries ${departingName} ${JSON.stringify(edgeProperties[departingName])}, where its type declares ${JSON.stringify(expectedEdgeProperties[departingName])}`);
						return;
					}
					const isRootOwning = fromNode.role === ROOT_ROLE && ROOT_OWNING_EDGE_TYPE_BY_ROLE[toNode.role] === oneEdge.type;
					const isSchemeOwning = oneEdge.type === 'HAS_VALUE' && fromNode.role === 'DmeOptionSet' && toNode.role === 'DmeOptionValue';
					const isHeaderOwning = oneEdge.type === 'HAS_SUPPORT' && fromNode.role === 'DmeSupport' && toNode.role === 'DmeSupport';
					if (isRootOwning || isSchemeOwning || isHeaderOwning) {
						ownerStableIdListByChild.set(toNode.stableId, (ownerStableIdListByChild.get(toNode.stableId) || []).concat([fromNode.stableId]));
						if (isSchemeOwning) {
							statements.set(tripleStatementOf({ subjectIri: termIriOf(toNode), predicateIri: IRI.SKOS_IN_SCHEME, objectText: `<${termIriOf(fromNode)}>` }), {});
						}
						return;
					}
					if (isReferences) {
						if (REFERENCES_LOCATOR_LIST.indexOf(edgeProperties.locator) === -1) {
							faultList.push(`REFERENCES ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has locator ${JSON.stringify(edgeProperties.locator)}, which this instrument does not read`);
							return;
						}
						statements.set(tripleStatementOf({ subjectIri: termIriOf(fromNode), predicateIri: edgeProperties.locator, objectText: `<${termIriOf(toNode)}>` }), {});
						return;
					}
					if (PREDICATE_IRI_BY_TRIPLE_EDGE_TYPE[oneEdge.type] === undefined) {
						faultList.push(`edge ${oneEdge.type} (${fromNode.role} -> ${toNode.role}) ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has no reading`);
						return;
					}
					statements.set(tripleStatementOf({ subjectIri: termIriOf(fromNode), predicateIri: PREDICATE_IRI_BY_TRIPLE_EDGE_TYPE[oneEdge.type], objectText: `<${termIriOf(toNode)}>` }), {});
				});
				edgeCountBySignature.forEach((edgeCount, edgeSignatureText) => {
					if (edgeCount > 1) {
						faultList.push(`edge ${edgeSignatureText} appears ${edgeCount} times: one statement is one edge`);
					}
				});

				// NODES: each term's properties, labels, structure, identity and file
				sourceNodeList.forEach((oneNode) => {
					const { stableId, role, properties } = oneNode;
					const unreadPropertyName = Object.keys(properties).find((propertyName) => !accountedPropertyNameSet.has(propertyName));
					if (unreadPropertyName !== undefined) {
						faultList.push(`node '${stableId}' (${role}) carries a property the round trip does not account for: '${unreadPropertyName}'; every property is a compared statement, a ruled check or a framework field`);
						return;
					}
					const subjectIri = properties.termIri;
					if (typeof subjectIri !== 'string' || subjectIri.length === 0) {
						faultList.push(`node '${stableId}' carries no termIri; every term's triples are keyed by its full IRI`);
						return;
					}
					// rdfTypeList and crossRefs are written on every term (the walk, and the framework's finalizer): an absent one is a fault,
					// never read as an empty list
					const absentRuledPropertyName = ['rdfTypeList', 'crossRefs'].find((propertyName) => typeof properties[propertyName] !== 'string');
					if (absentRuledPropertyName !== undefined) {
						faultList.push(`node '${stableId}' carries no ${absentRuledPropertyName}; every term carries one (an empty list is written as [])`);
						return;
					}
					const rdfTypeIriList = JSON.parse(properties.rdfTypeList);
					const subjectReading = readingOf({ subjectIri, typeIriList: rdfTypeIriList, statesPrefixDeclaration: properties.prefixName !== undefined });
					if (subjectReading.problemText !== undefined || subjectReading.reading.role !== role) {
						faultList.push(`node '${stableId}' (${role}) carries rdfTypeList ${properties.rdfTypeList}, which does not decide that role (${subjectReading.problemText || subjectReading.reading.role})`);
						return;
					}
					const expectedLabelList = [FORGED_NODE_LABEL, subjectReading.reading.perStandardLabel, role].sort();
					const actualLabelList = oneNode.labels.filter((oneLabel) => REPLAY_BLOCK_LABEL_LIST.indexOf(oneLabel) === -1 && !BRIDGE_PAIR_LABEL_RE.test(oneLabel)).slice().sort();
					if (JSON.stringify(actualLabelList) !== JSON.stringify(expectedLabelList)) {
						faultList.push(`node '${stableId}' has labels ${JSON.stringify(oneNode.labels)}, not ${JSON.stringify(expectedLabelList)} (plus a replay block label)`);
						return;
					}
					rdfTypeIriList.forEach((typeIri) => statements.set(tripleStatementOf({ subjectIri, predicateIri: IRI.RDF_TYPE, objectText: `<${typeIri}>` }), {}));
					Object.keys(LITERAL_READING_BY_PROPERTY_NAME).filter((propertyName) => properties[propertyName] !== undefined).forEach((propertyName) => {
						const literalReading = LITERAL_READING_BY_PROPERTY_NAME[propertyName];
						const lexicalFormList = literalReading.isMany ? JSON.parse(properties[propertyName]) : [String(properties[propertyName])];
						lexicalFormList.forEach((lexicalForm) => statements.set(tripleStatementOf({
							subjectIri,
							predicateIri: literalReading.predicateIri,
							objectText: literalTextOf({ lexicalForm, datatypeIri: literalReading.datatypeIri || IRI.RDF_LANG_STRING, languageTag: literalReading.languageTag }),
						}), {}));
					});
					Object.keys(LIST_PREDICATE_IRI_BY_PROPERTY_NAME).filter((propertyName) => properties[propertyName] !== undefined)
						.forEach((propertyName) => statements.set(tripleStatementOf({ subjectIri, predicateIri: LIST_PREDICATE_IRI_BY_PROPERTY_NAME[propertyName], objectText: listTextOf(JSON.parse(properties[propertyName])) }), {}));
					JSON.parse(properties.crossRefs).forEach((oneCrossRef) => statements.set(tripleStatementOf({ subjectIri, predicateIri: oneCrossRef.locator, objectText: `<${oneCrossRef.raw}>` }), {}));
					const ownerStableIdList = ownerStableIdListByChild.get(stableId) || [];
					statements.set(structureStatementOf({ stableId, role, parentId: properties.parentId, ownerStableId: ownerStableIdList.length === 1 ? ownerStableIdList[0] : `${ownerStableIdList.length} owners` }), {});
					statements.set(identityStatementOf({ stableId, name: properties.name, nodePath: properties.path }), {});
					statements.set(fileStatementOf({ stableId, sourceFileName: properties.sourceFileName }), {});
					if (properties[TERM_CURIE_PROPERTY_NAME] !== undefined) {
						statements.set(curieStatementOf({ stableId, termCurie: properties[TERM_CURIE_PROPERTY_NAME] }), {});
					}
				});
				if (faultList.length > 0) {
					callback('', { fault: `${faultList.length} emission fault(s); first: ${faultList[0]}` });
					return;
				}
				callback('', { statements, stats: { nodeCount: graph.nodes.length, edgeCount: graph.edges.length, termNodeCount: sourceNodeList.length, rootStableId, statementCount: statements.size } });
			});
		};

		const omissionDeclaration = Object.freeze({
			rule: ruleModulePath,
			kindPropertyName: 'omittedKind',
			kindList: Object.freeze([]),
			textBearingKindList: Object.freeze([]),
			textPropertyName: '',
			caveatText: 'Nothing is omitted: every triple of both files is restated from the graph (an RDF collection as one statement covering its head and cell triples).',
		});

		const semanticValidationLimit =
			'STATEMENT-LEVEL round trip of EDUcore\'s two ontology Turtle files (educoreOntology.ttl, 928 triples; educoreOntologyShapes.ttl, 482), ' +
			'read on the source side by the shared reader lib/turtle-reader (proven triple for triple against rdflib in Phase 2) and rebuilt from the ' +
			'graph alone: rdf:type from rdfTypeList; every literal from its carried property (label, comment, description = skos:definition, ' +
			'prefLabel, scopeNote, notation, the graph* JSON lists, statesRule, proof, versionInfo, title, documentDescription, created, the vann ' +
			'pair, the SHACL message, select, prefix, namespace, minCount, maxCount, deactivated) with its datatype or language; every RDF ' +
			'collection (owl:disjointUnionOf, sh:in, sh:or, sh:xone, sh:path) as ONE statement covering its head triple and its cell triples; ' +
			'skos:inScheme from HAS_VALUE; rdfs:subClassOf, rdfs:subPropertyOf and owl:inverseOf from SUBCLASS_OF, SUBPROPERTY_OF and INVERSE_OF; ' +
			'every other statement to a term the files define from REFERENCES (locator = predicate); every statement to an IRI they do not define ' +
			'from crossRefs. NODES: every subject is also a structure statement (role; parentId; its one owning edge: the root, its concept scheme, ' +
			'or for a borrowed term its file\'s header), an identity statement (name = local name, path = CURIE) and a file statement; two nodes ' +
			'with one stableId, an unaccounted property, wrong labels, another _source, a second root, a duplicated edge, an undeclared edge ' +
			'property and an edge with no reading are emission faults. EXPLICITLY OMITTED: nothing. NOT modelled: comments and layout of the ' +
			'Turtle, the @prefix declarations themselves (they decide the CURIEs, which the structure statements compare), triple ORDER, blank ' +
			'node labels, searchText and depth (derived by the framework), and the root\'s provenance fields.';

		return { canonicalizeSource, emitFromGraph, semanticValidationLimit, omissionDeclaration };
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
