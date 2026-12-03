'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// dctermsRoundTripPair.js — H4 for the DCMI Metadata Terms forge (odite P1b; DESIGN-dctermsForge-113026 §5). STATEMENT level, as natural
// as RDF gets: one statement per triple. A SOURCE-side canonicalizer and a GRAPH-side emitter held apart on purpose:
//   canonicalizeSource  reads dublin_core_terms.nt with its OWN line splitter (it shares no code with lib/nTriplesLoader.js or
//                       lib/dctermsWalk.js): every line '<s> <p> <o> .' is the statement 'triple|<s> <p> <o>', <o> byte for byte.
//   emitFromGraph       reads only the materialized graph and REBUILDS every triple: the type from rdfTypeList, the literals from the
//                       carried properties (its OWN reading table below), the native IRIs from SUBPROPERTY_OF / SUBCLASS_OF / REFERENCES
//                       edges, the foreign IRIs from crossRefs.
// What the two sides still take from lib/dctermsSourceProfile.json: the native namespace, and the omissions (the namespace node's
// predicates and the errata). README_ValidationCertificate.md lists it.
//
// NODES, NOT ONLY STATEMENTS (the P1 lesson). Beside the triples, every term is a 'structure' statement (its role, its parentId, the
// owner of its one owning edge) and an 'identity' statement (name and path, both its local name). So a node the graph lacks is LOST,
// a node the source lacks is INVENTED, and an orphan or a misplaced node is a mismatch. Two graph nodes with one stableId, a property
// the round trip does not account for, wrong labels, another _source, a second root, a duplicated edge and an edge property its type
// does not declare are emission FAULTS (each would otherwise collapse into a statement the Map already holds, or go unread).
//
// EXPLICITLY OMITTED, each naming its kind: the namespace node's three statements (namespaceNodeStatement: a new forge's root carries no
// extra property, rootNode.js / MIGRATING_BUNDLE_LIST; DECOROUS_INKWELL ruling B, 2026-12-03) and each declared erratum's triple
// (sourceErratum; README_ERRATA.md). Domain: 696 of the 700 triples.

const fs = require('fs');
const path = require('path');
const sourceProfile = require('./dctermsSourceProfile.json');
const dctermsForgeDeclaration = require('./dctermsForgeDeclaration');
const { universalMintPropertyNameListFor } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'contractGraphKit'));

const ROOT_ROLE = 'DmeStandardRoot';
// layers the source states nothing about, excluded BY ROLE so the exclusion is a stated decision; any other unknown role faults
const NOT_SOURCE_ROLE_LIST = Object.freeze(['DmeEmbedText', 'HubReference', 'HubDefinition']);
const NAMESPACE_IRI = sourceProfile.nativeNamespaceIri;
const RDF_TYPE_IRI = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const XSD_DATE_IRI = 'http://www.w3.org/2001/XMLSchema#date';
const SOURCE_LINE_REGEX = /^(<[^>]*>) (<[^>]*>) (.+) \.$/;

const OMITTED_KIND = Object.freeze({ NAMESPACE_NODE_STATEMENT: 'namespaceNodeStatement', SOURCE_ERRATUM: 'sourceErratum' });
const OMITTED_KIND_PROPERTY_NAME = 'omittedKind';
const OMITTED_TEXT_PROPERTY_NAME = 'text';
const omitted = (kind, text) => ({ explicitlyOmitted: true, [OMITTED_KIND_PROPERTY_NAME]: kind, [OMITTED_TEXT_PROPERTY_NAME]: text });

// THE EMITTER'S OWN READINGS (restated, not imported from the walk or the profile's dispositions)
// the role and per-standard label each role-deciding rdf:type gives, and the one type carried without deciding
const READING_BY_TYPE_IRI = Object.freeze({
	'http://www.w3.org/2000/01/rdf-schema#Class': Object.freeze({ role: 'DmeClass', perStandardLabel: 'DctermsClass' }),
	'http://www.w3.org/1999/02/22-rdf-syntax-ns#Property': Object.freeze({ role: 'DmeProperty', perStandardLabel: 'DctermsProperty' }),
	'http://www.w3.org/2000/01/rdf-schema#Datatype': Object.freeze({ role: 'DmeSupport', perStandardLabel: 'DctermsSyntaxEncodingScheme' }),
	'http://purl.org/dc/dcam/VocabularyEncodingScheme': Object.freeze({ role: 'DmeSupport', perStandardLabel: 'DctermsVocabularyEncodingScheme' }),
});
const OWNING_EDGE_TYPE_BY_ROLE = Object.freeze({ DmeClass: 'HAS_CLASS', DmeProperty: 'HAS_PROPERTY', DmeSupport: 'HAS_SUPPORT' });
// each carried property that restates one triple: its predicate and how its object is written
const OBJECT_FORM = Object.freeze({ ENGLISH_LITERAL: 'englishLiteral', DATE_LITERAL: 'dateLiteral', IRI: 'iri' });
const TRIPLE_READING_BY_PROPERTY_NAME = Object.freeze({
	label: Object.freeze({ predicateIri: 'http://www.w3.org/2000/01/rdf-schema#label', objectForm: OBJECT_FORM.ENGLISH_LITERAL }),
	description: Object.freeze({ predicateIri: 'http://www.w3.org/2000/01/rdf-schema#comment', objectForm: OBJECT_FORM.ENGLISH_LITERAL }),
	usageNote: Object.freeze({ predicateIri: 'http://purl.org/dc/terms/description', objectForm: OBJECT_FORM.ENGLISH_LITERAL }),
	issued: Object.freeze({ predicateIri: 'http://purl.org/dc/terms/issued', objectForm: OBJECT_FORM.DATE_LITERAL }),
	isDefinedBy: Object.freeze({ predicateIri: 'http://www.w3.org/2000/01/rdf-schema#isDefinedBy', objectForm: OBJECT_FORM.IRI }),
});
// each native edge type that restates one triple, and the edge properties it may carry (the kit stamps provenanceTier 'structural')
const STRUCTURAL_PROVENANCE_TIER = 'structural';
const REFERENCES_LOCATOR_LIST = Object.freeze(['http://purl.org/dc/dcam/rangeIncludes', 'http://purl.org/dc/dcam/domainIncludes']);
const PREDICATE_IRI_BY_TRIPLE_EDGE_TYPE = Object.freeze({
	SUBPROPERTY_OF: 'http://www.w3.org/2000/01/rdf-schema#subPropertyOf',
	SUBCLASS_OF: 'http://www.w3.org/2000/01/rdf-schema#subClassOf',
});
const READ_PROPERTY_NAME_LIST = Object.freeze(Object.keys(TRIPLE_READING_BY_PROPERTY_NAME).concat(['rdfTypeList', 'crossRefs', 'sourceErratum']));
const VECTOR_FIELD_PROPERTY_NAME_LIST = Object.freeze(['embedding', 'embeddingModelVersion', 'embeddingRef']);
const FRAMEWORK_FIELD_NAME_LIST = Object.freeze(universalMintPropertyNameListFor({ stableUriPropertyName: dctermsForgeDeclaration.stableUriPropertyName })
	.concat(['stableId', 'depth'], VECTOR_FIELD_PROPERTY_NAME_LIST));
const accountedPropertyNameSet = new Set(READ_PROPERTY_NAME_LIST.concat(FRAMEWORK_FIELD_NAME_LIST));
const FORGED_NODE_LABEL = 'ForgedNode';
// the labels replay stamps on a block's nodes, and a bridge's pair-scoped scaffold label on a cited node (the SCD pair's two rules)
const REPLAY_BLOCK_LABEL_LIST = Object.freeze(['StandardBase', 'StandardLayer']);
const BRIDGE_PAIR_LABEL_RE = new RegExp(require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'graph-contract')).BRIDGE_PAIR_LABEL_PATTERN_SOURCE);

const tripleStatementOf = ({ subjectIri, predicateIri, objectText }) => `triple|<${subjectIri}> <${predicateIri}> ${objectText}`;
const structureStatementOf = ({ stableId, role, parentId, ownerStableId }) => `structure|${stableId}|${role}|parent=${parentId}|owner=${ownerStableId}`;
const identityStatementOf = ({ stableId, name, nodePath }) => `identity|${stableId}|name=${name}|path=${nodePath}`;
// an N-Triples string literal body (ECHAR for the four characters the grammar requires escaped)
const escapedLexical = (lexicalForm) => String(lexicalForm).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
const OBJECT_TEXT_BY_FORM = Object.freeze({
	[OBJECT_FORM.ENGLISH_LITERAL]: (propertyText) => `"${escapedLexical(propertyText)}"@en`,
	[OBJECT_FORM.DATE_LITERAL]: (propertyText) => `"${escapedLexical(propertyText)}"^^<${XSD_DATE_IRI}>`,
	[OBJECT_FORM.IRI]: (propertyText) => `<${propertyText}>`,
});
const erratumTripleTextOf = (oneErratum) => `<${oneErratum.subjectIri}> <${oneErratum.predicateIri}> <${oneErratum.objectIri}>`;

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ ruleModulePath } = {}) => {
		if (typeof ruleModulePath !== 'string' || ruleModulePath.length === 0) {
			throw new Error(`${moduleName} REFUSED: ruleModulePath is required (the omission declaration names the module that declares the omissions)`);
		}

		// -----------------------------------------------------------------
		// canonicalizeSource — dublin_core_terms.nt → Map<statementKey, statement>
		// -----------------------------------------------------------------
		const canonicalizeSource = ({ snapshotPath, verifiedFileList }, callback) => {
			const snapshotDirPath = fs.statSync(snapshotPath).isDirectory() ? snapshotPath : path.dirname(snapshotPath);
			const verifiedNameList = (verifiedFileList || []).map((oneEntry) => (typeof oneEntry === 'string' ? oneEntry : oneEntry.relativePath));
			if (verifiedNameList.indexOf(sourceProfile.sourceFileName) === -1) {
				callback(`${moduleName}: the verified snapshot does not list ${sourceProfile.sourceFileName}`);
				return;
			}
			const erratumTripleTextSet = new Set(sourceProfile.erratumList.map(erratumTripleTextOf));
			const statements = new Map();
			const typeIriListBySubject = new Map();
			let tripleCount = 0;
			const lineTextList = fs.readFileSync(path.join(snapshotDirPath, sourceProfile.sourceFileName), 'utf8').split('\n').filter((lineText) => lineText !== '');
			for (let lineIndex = 0; lineIndex < lineTextList.length; lineIndex++) {
				const lineMatch = lineTextList[lineIndex].match(SOURCE_LINE_REGEX);
				if (lineMatch === null) {
					callback(`${moduleName}: line ${lineIndex + 1} of ${sourceProfile.sourceFileName} is not '<s> <p> <o> .': ${lineTextList[lineIndex].slice(0, 120)}`);
					return;
				}
				const [, subjectText, predicateText, objectText] = lineMatch;
				const tripleText = `${subjectText} ${predicateText} ${objectText}`;
				tripleCount += 1;
				if (subjectText === `<${NAMESPACE_IRI}>`) {
					statements.set(`triple|${tripleText}`, omitted(OMITTED_KIND.NAMESPACE_NODE_STATEMENT, tripleText));
					continue;
				}
				if (erratumTripleTextSet.has(tripleText)) {
					statements.set(`triple|${tripleText}`, omitted(OMITTED_KIND.SOURCE_ERRATUM, tripleText));
					continue;
				}
				statements.set(`triple|${tripleText}`, {});
				if (predicateText === `<${RDF_TYPE_IRI}>`) {
					typeIriListBySubject.set(subjectText.slice(1, -1), (typeIriListBySubject.get(subjectText.slice(1, -1)) || []).concat([objectText.slice(1, -1)]));
				}
			}
			// every term subject: its structure (role by its role-deciding type, hung from the namespace node) and its identity
			const unreadSubject = Array.from(typeIriListBySubject.keys()).find((subjectIri) => typeIriListBySubject.get(subjectIri).filter((typeIri) => READING_BY_TYPE_IRI[typeIri] !== undefined).length !== 1);
			if (unreadSubject !== undefined) {
				callback(`${moduleName}: subject <${unreadSubject}> has rdf:type ${JSON.stringify(typeIriListBySubject.get(unreadSubject))}, not exactly one role-deciding type this instrument reads`);
				return;
			}
			typeIriListBySubject.forEach((typeIriList, subjectIri) => {
				const reading = READING_BY_TYPE_IRI[typeIriList.find((typeIri) => READING_BY_TYPE_IRI[typeIri] !== undefined)];
				const localName = subjectIri.slice(NAMESPACE_IRI.length);
				statements.set(structureStatementOf({ stableId: subjectIri, role: reading.role, parentId: NAMESPACE_IRI, ownerStableId: NAMESPACE_IRI }), {});
				statements.set(identityStatementOf({ stableId: subjectIri, name: localName, nodePath: localName }), {});
			});
			callback('', { statements, stats: { tripleCount, termCount: typeIriListBySubject.size, statementCount: statements.size } });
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
				if (rootNodeList.length !== 1 || rootNodeList[0].stableId !== NAMESPACE_IRI) {
					callback('', { fault: `the graph holds ${rootNodeList.length} ${ROOT_ROLE} node(s) (${rootNodeList.map((oneNode) => oneNode.stableId).join(', ')}): one standard has exactly one root, ${NAMESPACE_IRI}` });
					return;
				}
				const sourceNodeList = graph.nodes.filter((oneNode) => oneNode.role !== ROOT_ROLE && NOT_SOURCE_ROLE_LIST.indexOf(oneNode.role) === -1);
				const nodeCountByStableId = graph.nodes.reduce((countById, oneNode) => countById.set(oneNode.stableId, (countById.get(oneNode.stableId) || 0) + 1), new Map());
				nodeCountByStableId.forEach((nodeCount, stableId) => {
					if (nodeCount > 1) {
						faultList.push(`the graph holds ${nodeCount} nodes with stableId '${stableId}': one term is one node`);
					}
				});
				const nodeByStableId = new Map(graph.nodes.map((oneNode) => [oneNode.stableId, oneNode]));
				graph.nodes.filter((oneNode) => NOT_SOURCE_ROLE_LIST.indexOf(oneNode.role) === -1 && oneNode.properties._source !== dctermsForgeDeclaration.standardSource)
					.forEach((oneNode) => faultList.push(`node '${oneNode.stableId}' carries _source ${JSON.stringify(oneNode.properties._source)}, not '${dctermsForgeDeclaration.standardSource}'`));

				// EDGES: each once (type, ends, locator); owning edges by child; the triple edges restated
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
					if (OWNING_EDGE_TYPE_BY_ROLE[toNode.role] === oneEdge.type && fromNode.role === ROOT_ROLE) {
						ownerStableIdListByChild.set(toNode.stableId, (ownerStableIdListByChild.get(toNode.stableId) || []).concat([fromNode.stableId]));
						return;
					}
					if (isReferences) {
						if (REFERENCES_LOCATOR_LIST.indexOf(edgeProperties.locator) === -1) {
							faultList.push(`REFERENCES ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has locator ${JSON.stringify(edgeProperties.locator)}, not one of ${REFERENCES_LOCATOR_LIST.join(', ')}`);
							return;
						}
						statements.set(tripleStatementOf({ subjectIri: oneEdge.fromStableId, predicateIri: edgeProperties.locator, objectText: `<${oneEdge.toStableId}>` }), {});
						return;
					}
					if (PREDICATE_IRI_BY_TRIPLE_EDGE_TYPE[oneEdge.type] === undefined) {
						faultList.push(`edge ${oneEdge.type} (${fromNode.role} -> ${toNode.role}) ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has no reading`);
						return;
					}
					statements.set(tripleStatementOf({ subjectIri: oneEdge.fromStableId, predicateIri: PREDICATE_IRI_BY_TRIPLE_EDGE_TYPE[oneEdge.type], objectText: `<${oneEdge.toStableId}>` }), {});
				});
				edgeCountBySignature.forEach((edgeCount, edgeSignatureText) => {
					if (edgeCount > 1) {
						faultList.push(`edge ${edgeSignatureText} appears ${edgeCount} times: one statement is one edge`);
					}
				});

				// NODES: each term's properties, labels, structure and identity
				const erratumIdListBySubject = sourceProfile.erratumList.reduce((byId, oneErratum) => ({ ...byId, [oneErratum.subjectIri]: (byId[oneErratum.subjectIri] || []).concat([oneErratum.erratumId]) }), {});
				sourceNodeList.forEach((oneNode) => {
					const { stableId, role, properties } = oneNode;
					if (OWNING_EDGE_TYPE_BY_ROLE[role] === undefined) {
						faultList.push(`node '${stableId}' has role ${role}, which no rdf:type of the source maps to`);
						return;
					}
					const unreadPropertyName = Object.keys(properties).find((propertyName) => !accountedPropertyNameSet.has(propertyName));
					if (unreadPropertyName !== undefined) {
						faultList.push(`node '${stableId}' (${role}) carries a property the round trip does not account for: '${unreadPropertyName}'; every property is a compared statement, a ruled check or a framework field`);
						return;
					}
					if (properties.termIri !== stableId || !stableId.startsWith(NAMESPACE_IRI)) {
						faultList.push(`node '${stableId}' carries termIri ${JSON.stringify(properties.termIri)}; a dcterms term's stableId is its IRI, under ${NAMESPACE_IRI}`);
						return;
					}
					const rdfTypeIriList = JSON.parse(properties.rdfTypeList || '[]');
					const decidingTypeIriList = rdfTypeIriList.filter((typeIri) => READING_BY_TYPE_IRI[typeIri] !== undefined);
					const reading = decidingTypeIriList.length === 1 ? READING_BY_TYPE_IRI[decidingTypeIriList[0]] : undefined;
					if (reading === undefined || reading.role !== role) {
						faultList.push(`node '${stableId}' (${role}) carries rdfTypeList ${properties.rdfTypeList}, which does not decide that role`);
						return;
					}
					const expectedLabelList = [FORGED_NODE_LABEL, reading.perStandardLabel, role].sort();
					const actualLabelList = oneNode.labels.filter((oneLabel) => REPLAY_BLOCK_LABEL_LIST.indexOf(oneLabel) === -1 && !BRIDGE_PAIR_LABEL_RE.test(oneLabel)).slice().sort();
					if (JSON.stringify(actualLabelList) !== JSON.stringify(expectedLabelList)) {
						faultList.push(`node '${stableId}' has labels ${JSON.stringify(oneNode.labels)}, not ${JSON.stringify(expectedLabelList)} (plus a replay block label)`);
						return;
					}
					const expectedErratumText = (erratumIdListBySubject[stableId] || []).slice().sort().join(',');
					if ((properties.sourceErratum === undefined ? '' : properties.sourceErratum) !== expectedErratumText) {
						faultList.push(`node '${stableId}' carries sourceErratum ${JSON.stringify(properties.sourceErratum)}, where the declared errata on it are ${JSON.stringify(expectedErratumText)}`);
						return;
					}
					rdfTypeIriList.forEach((typeIri) => statements.set(tripleStatementOf({ subjectIri: stableId, predicateIri: RDF_TYPE_IRI, objectText: `<${typeIri}>` }), {}));
					Object.keys(TRIPLE_READING_BY_PROPERTY_NAME).filter((propertyName) => properties[propertyName] !== undefined).forEach((propertyName) => {
						const tripleReading = TRIPLE_READING_BY_PROPERTY_NAME[propertyName];
						statements.set(tripleStatementOf({ subjectIri: stableId, predicateIri: tripleReading.predicateIri, objectText: OBJECT_TEXT_BY_FORM[tripleReading.objectForm](properties[propertyName]) }), {});
					});
					JSON.parse(properties.crossRefs || '[]').forEach((oneCrossRef) => statements.set(tripleStatementOf({ subjectIri: stableId, predicateIri: oneCrossRef.locator, objectText: `<${oneCrossRef.raw}>` }), {}));
					const ownerStableIdList = ownerStableIdListByChild.get(stableId) || [];
					statements.set(structureStatementOf({ stableId, role, parentId: properties.parentId, ownerStableId: ownerStableIdList.length === 1 ? ownerStableIdList[0] : `${ownerStableIdList.length} owners` }), {});
					statements.set(identityStatementOf({ stableId, name: properties.name, nodePath: properties.path }), {});
				});
				if (faultList.length > 0) {
					callback('', { fault: `${faultList.length} emission fault(s); first: ${faultList[0]}` });
					return;
				}
				callback('', { statements, stats: { nodeCount: graph.nodes.length, edgeCount: graph.edges.length, termNodeCount: sourceNodeList.length, statementCount: statements.size } });
			});
		};

		const omissionDeclaration = Object.freeze({
			rule: ruleModulePath,
			kindPropertyName: OMITTED_KIND_PROPERTY_NAME,
			kindList: Object.freeze(Object.values(OMITTED_KIND)),
			textBearingKindList: Object.freeze(Object.values(OMITTED_KIND)),
			textPropertyName: OMITTED_TEXT_PROPERTY_NAME,
			caveatText:
				'namespaceNodeStatement is one of the three statements DCMI makes about the namespace node itself (dcterms:title "DCMI Metadata ' +
				'Terms - other", dcterms:publisher <http://purl.org/dc/aboutdcmi#DCMI>, dcterms:modified "2012-06-14"). The forge framework refuses a ' +
				'root extra property for any forge outside MIGRATING_BUNDLE_LIST (lib/forge-framework/rootNode.js), so the root cannot carry them; a ' +
				'future framework allowance could (README_ERRATA.md, follow-up, not a defect). sourceErratum is the triple of a declared erratum ' +
				'(README_ERRATA.md E1: dcterms:format dcam:rangeIncludes dcterms:Extent, a term DCMI defines nowhere); its subject carries sourceErratum.',
		});

		const semanticValidationLimit =
			'STATEMENT-LEVEL round trip of DCMI\'s dublin_core_terms.nt over 696 of its 700 triples: every triple about a term, keyed byte for byte ' +
			'as <s> <p> <o>, rebuilt from the graph alone (rdf:type from rdfTypeList; rdfs:label, rdfs:comment, dcterms:description, dcterms:issued ' +
			'and rdfs:isDefinedBy from label, description, usageNote, issued and isDefinedBy; rdfs:subPropertyOf, rdfs:subClassOf, dcam:rangeIncludes ' +
			'and dcam:domainIncludes to a dcterms term from SUBPROPERTY_OF, SUBCLASS_OF and REFERENCES edges; every IRI-valued statement to another ' +
			'vocabulary from crossRefs). NODES: every term is also a structure statement (role, parentId, its one owning edge from the root) and an ' +
			'identity statement (name and path, its local name); two nodes with one stableId, an unaccounted property, wrong labels, another _source, ' +
			'a second root, a duplicated edge and an undeclared edge property are emission faults. EXPLICITLY OMITTED and listed: the namespace node\'s ' +
			'3 statements and erratum E1\'s 1 triple (see the omission caveat). NOT modelled: the unparsed .ttl and .rdf (the same triples, measured ' +
			'isomorphic in P1b survey Q1), triple ORDER, searchText and depth (derived by the framework), and the root\'s provenance fields.';

		return { canonicalizeSource, emitFromGraph, semanticValidationLimit, omissionDeclaration };
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
