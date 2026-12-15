'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// educoredmeontologyWalk.js — the H3 walk of the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3). PURE.
//
// TWO STAGES, so that nothing here throws as control flow (the DCMI walk's form, forges/dcterms/lib/dctermsWalk.js):
//   graphPlanOf        reads the loaded snapshot (both files, through lib/turtle-reader) and the profile
//                      (lib/educoredmeontologySourceProfile.json) and returns the whole graph as a PLAN, or the first problem as text.
//   emitContractGraph  refuses ONCE, at its boundary, if the plan names a problem (the framework's one sanctioned refusal channel for
//                      the pure layer), else mints the plan through the kit.
//
// THE MODEL (work order D4, D5, D6; identity: lib/educoredmeontologyIdentity.js):
//   one node per IRI subject of either file (the snapshot is ONE graph: a shape in one file names a class in the other), in one role:
//     an owl:Ontology header                 DmeSupport (EducoredmeontologyDocumentHeader), on the root            (D6: one per file)
//     a subject outside the own namespace    DmeSupport (EducoredmeontologyBorrowedTerm), UNDER its file's header   (D6: borrowed)
//     an own subject                         the role of its ONE role-deciding rdf:type (profile termReadingByTypeIri); a concept
//                                            (DmeOptionValue) under its one skos:inScheme scheme by HAS_VALUE, every other on the root
//     an own untyped subject                 the reading its declared predicate gives (sh:prefix: a prefix declaration)
//   SUBCLASS_OF, SUBPROPERTY_OF, INVERSE_OF  rdfs:subClassOf / rdfs:subPropertyOf / owl:inverseOf to a minted term
//   REFERENCES { locator }                   every other IRI statement to a minted term (domain, range, sh:property, sh:path ...)
//   crossRefs [{ raw, locator }]             an IRI statement to an IRI no subject of the snapshot names (xsd:string, the licence page,
//                                            the version IRI, skos:exactMatch): another vocabulary's IRI or an address, verbatim
//   <list>Json                               an RDF collection object, as a JSON array of its item IRIs in order
//                                            (carried names end in Json, not List: the graph contract's name rule reads a
//                                            name ending in List as list-valued; rdfTypeList alone is exempted, for DCMI)
//   carried literals                         by the profile's carriedName; 'many' as a sorted JSON array
// CARRIED ON EVERY TERM: termIri (the full IRI, D5), rdfTypeList (sorted JSON), sourceFileName (the file that states it).
//
// THE RULES (each a problem by name, never a repair): every predicate has a disposition; every rdf:type is role-deciding or carried
// only; a term takes its role from exactly one type; a literal has the disposition's datatype and language; a 'one' value is stated
// at most once; a native target is a minted subject and a crossRef target is not; a list is a well-formed collection of IRIs used
// once; a subject is stated in one file only; every blank node is a list cell; a concept is in exactly one minted scheme; the CURIE
// and the naming rule (identity).

const path = require('path');
const { DME_ROLES, EDGE_TYPES, rootOwnershipEdgeTypeFor } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'refuse'));
const educoredmeontologyIdentity = require('./educoredmeontologyIdentity');

const TERM_KIND = Object.freeze({ IRI: 'iri', BLANK_NODE: 'blankNode', LITERAL: 'literal' });
const DESCRIPTION_CARRIED_NAME = 'description';
const TERM_IRI_PROPERTY_NAME = 'termIri';
// a borrowed term's bare CURIE (its stableId is educoredmeontology:borrowed/<curie>); PESC_LD's name for the same thing
const TERM_CURIE_PROPERTY_NAME = 'termCurie';
const RDF_TYPE_LIST_PROPERTY_NAME = 'rdfTypeList';
const SOURCE_FILE_NAME_PROPERTY_NAME = 'sourceFileName';
const CROSS_REFS_PROPERTY_NAME = 'crossRefs';
const VALUE_COUNT = Object.freeze({ ONE: 'one', MANY: 'many' });
const CARRIED_AS = Object.freeze({ INTEGER: 'integer' });
const INTEGER_LEXICAL_PATTERN = /^(0|[1-9][0-9]*)$/;
const OBJECT_READING = Object.freeze({ NATIVE_EDGE: 'nativeEdge', CROSS_REF: 'crossRef', NATIVE_EDGE_OR_CROSS_REF: 'nativeEdgeOrCrossRef' });

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
const blankNodeKeyOf = ({ sourceFileName, blankNodeLabel }) => `${sourceFileName}#${blankNodeLabel}`;

// listItemIriListOf — an RDF collection read from its cells: { itemIriList } | { problemText }; each cell it walks is added to usedCellSet
const listItemIriListOf = ({ headCellKey, cellStatementListByKey, sourceProfile, usedCellSet }) => {
	const itemIriList = [];
	let cellKey = headCellKey;
	while (cellKey !== null) {
		if (usedCellSet.has(cellKey)) {
			return { problemText: `list cell ${cellKey} is reached twice: a collection is a chain used once` };
		}
		usedCellSet.add(cellKey);
		const cellStatementList = cellStatementListByKey[cellKey] || [];
		const firstList = cellStatementList.filter((oneTriple) => oneTriple.predicateIri === sourceProfile.listFirstPredicateIri);
		const restList = cellStatementList.filter((oneTriple) => oneTriple.predicateIri === sourceProfile.listRestPredicateIri);
		if (firstList.length !== 1 || restList.length !== 1 || cellStatementList.length !== 2) {
			return { problemText: `blank node ${cellKey} is not a list cell (one rdf:first, one rdf:rest, nothing else): it states ${JSON.stringify(cellStatementList.map((oneTriple) => oneTriple.predicateIri))}` };
		}
		if (firstList[0].objectTerm.termKind !== TERM_KIND.IRI) {
			return { problemText: `list cell ${cellKey} holds a ${firstList[0].objectTerm.termKind} item (line ${firstList[0].lineNumber}); this forge reads lists of IRIs only` };
		}
		itemIriList.push(firstList[0].objectTerm.iri);
		const restTerm = restList[0].objectTerm;
		if (restTerm.termKind === TERM_KIND.IRI && restTerm.iri === sourceProfile.listNilIri) {
			cellKey = null;
		} else if (restTerm.termKind === TERM_KIND.BLANK_NODE) {
			cellKey = blankNodeKeyOf({ sourceFileName: restList[0].sourceFileName, blankNodeLabel: restTerm.blankNodeLabel });
		} else {
			return { problemText: `list cell ${cellKey} has rdf:rest ${JSON.stringify(restTerm)}, neither rdf:nil nor another cell` };
		}
	}
	return { itemIriList };
};

// subjectReadingOf — one IRI subject's role, label and parent kind: { reading, rdfTypeIriList, isBorrowed, isHeader } | { problemText }
const subjectReadingOf = ({ subjectIri, statementList, sourceProfile }) => {
	const typeStatementList = statementList.filter((oneTriple) => oneTriple.predicateIri === sourceProfile.rdfTypePredicateIri);
	const nonIriType = typeStatementList.find((oneTriple) => oneTriple.objectTerm.termKind !== TERM_KIND.IRI);
	if (nonIriType !== undefined) {
		return { problemText: `<${subjectIri}> has an rdf:type that is not an IRI (line ${nonIriType.lineNumber})` };
	}
	const rdfTypeIriList = typeStatementList.map((oneTriple) => oneTriple.objectTerm.iri).sort(compareText);
	const unreadTypeIri = rdfTypeIriList.find((typeIri) => typeIri !== sourceProfile.documentHeaderTypeIri && sourceProfile.termReadingByTypeIri[typeIri] === undefined && sourceProfile.carriedOnlyTypeIriList.indexOf(typeIri) === -1);
	if (unreadTypeIri !== undefined) {
		return { problemText: `<${subjectIri}> has rdf:type <${unreadTypeIri}>, a type the profile neither maps to a role nor carries (termReadingByTypeIri, carriedOnlyTypeIriList): refused, never guessed` };
	}
	if (rdfTypeIriList.indexOf(sourceProfile.documentHeaderTypeIri) !== -1) {
		if (rdfTypeIriList.length !== 1) {
			return { problemText: `<${subjectIri}> is a document header (<${sourceProfile.documentHeaderTypeIri}>) that also types ${JSON.stringify(rdfTypeIriList)}: a header is a header only` };
		}
		return { reading: sourceProfile.documentHeaderReading, rdfTypeIriList, isHeader: true };
	}
	if (!subjectIri.startsWith(sourceProfile.ownNamespaceIri)) {
		return { reading: sourceProfile.borrowedTermReading, rdfTypeIriList, isBorrowed: true };
	}
	if (rdfTypeIriList.length === 0) {
		const readingPredicateList = Object.keys(sourceProfile.untypedSubjectReadingByPredicateIri).filter((predicateIri) => statementList.some((oneTriple) => oneTriple.predicateIri === predicateIri));
		if (readingPredicateList.length !== 1) {
			return { problemText: `<${subjectIri}> has no rdf:type and states ${readingPredicateList.length} of the predicates that read an untyped subject (${Object.keys(sourceProfile.untypedSubjectReadingByPredicateIri).join(', ')}): its role cannot be read, and none is guessed` };
		}
		return { reading: sourceProfile.untypedSubjectReadingByPredicateIri[readingPredicateList[0]], rdfTypeIriList };
	}
	const decidingTypeIriList = rdfTypeIriList.filter((typeIri) => sourceProfile.termReadingByTypeIri[typeIri] !== undefined);
	if (decidingTypeIriList.length !== 1) {
		return { problemText: `<${subjectIri}> has ${decidingTypeIriList.length} role-deciding rdf:type(s) ${JSON.stringify(decidingTypeIriList)} among ${JSON.stringify(rdfTypeIriList)}; a term takes its role from exactly one (termReadingByTypeIri)` };
	}
	return { reading: sourceProfile.termReadingByTypeIri[decidingTypeIriList[0]], rdfTypeIriList };
};

// literalProblemOf — a literal against its disposition: problem text, or undefined
const literalProblemOf = ({ subjectIri, oneTriple, literalDisposition }) => {
	const { objectTerm } = oneTriple;
	if (objectTerm.datatypeIri !== literalDisposition.datatypeIri || objectTerm.languageTag !== literalDisposition.languageTag) {
		return `<${subjectIri}> <${oneTriple.predicateIri}> has a literal of datatype <${objectTerm.datatypeIri}>${objectTerm.languageTag === undefined ? '' : ` @${objectTerm.languageTag}`} (line ${oneTriple.lineNumber}), where the profile reads <${literalDisposition.datatypeIri}>${literalDisposition.languageTag === undefined ? '' : ` @${literalDisposition.languageTag}`} (${literalDisposition.carriedName})`;
	}
	return undefined;
};

// graphPlanOf — the plan of one loaded snapshot: { nodeSpecList, edgeSpecList } | { problemText }
const graphPlanOf = ({ loaded, reservedFirstSegmentList, sourceProfile, rootStableId, standardSource }) => {
	// the naming rule compares names with the standard's own: an absent name would compare with nothing and pass every term
	if (typeof standardSource !== 'string' || standardSource.length === 0) {
		return { problemText: `the standard's name is ${JSON.stringify(standardSource)}: the naming rule needs it, and none is assumed` };
	}
	if (!Array.isArray(sourceProfile.schemeReservedDocumentIriList)) {
		return { problemText: `the source profile's schemeReservedDocumentIriList is ${JSON.stringify(sourceProfile.schemeReservedDocumentIriList)}: the headers the naming rule exempts are stated there ([] for none), and none is assumed` };
	}
	if (!Array.isArray(reservedFirstSegmentList) || reservedFirstSegmentList.length === 0) {
		return { problemText: `the reserved first segments are ${JSON.stringify(reservedFirstSegmentList)}: the naming rule needs the address scheme's, and none is assumed` };
	}
	if (rootStableId !== educoredmeontologyIdentity.ROOT_STABLE_ID) {
		return { problemText: `the root is ${rootStableId}, where the identity rule's root is ${educoredmeontologyIdentity.ROOT_STABLE_ID}` };
	}
	// the snapshot as ONE graph: IRI subjects' statements, list cells, and which file states each subject
	const statementListBySubjectIri = {};
	const cellStatementListByKey = {};
	const sourceFileNameBySubjectIri = {};
	const headerSubjectIriByFileName = {};
	for (let fileIndex = 0; fileIndex < loaded.fileReadingList.length; fileIndex++) {
		const { sourceFileName, tripleList } = loaded.fileReadingList[fileIndex];
		for (let tripleIndex = 0; tripleIndex < tripleList.length; tripleIndex++) {
			const oneTriple = { ...tripleList[tripleIndex], sourceFileName };
			if (oneTriple.subjectTerm.termKind === TERM_KIND.BLANK_NODE) {
				const cellKey = blankNodeKeyOf({ sourceFileName, blankNodeLabel: oneTriple.subjectTerm.blankNodeLabel });
				cellStatementListByKey[cellKey] = (cellStatementListByKey[cellKey] || []).concat([oneTriple]);
				continue;
			}
			const subjectIri = oneTriple.subjectTerm.iri;
			if (sourceFileNameBySubjectIri[subjectIri] !== undefined && sourceFileNameBySubjectIri[subjectIri] !== sourceFileName) {
				return { problemText: `<${subjectIri}> is stated in ${sourceFileNameBySubjectIri[subjectIri]} and in ${sourceFileName}: a term is stated in one file` };
			}
			sourceFileNameBySubjectIri[subjectIri] = sourceFileName;
			statementListBySubjectIri[subjectIri] = (statementListBySubjectIri[subjectIri] || []).concat([oneTriple]);
			if (oneTriple.predicateIri === sourceProfile.rdfTypePredicateIri && oneTriple.objectTerm.termKind === TERM_KIND.IRI && oneTriple.objectTerm.iri === sourceProfile.documentHeaderTypeIri) {
				headerSubjectIriByFileName[sourceFileName] = subjectIri;
			}
		}
	}
	const subjectIriList = Object.keys(statementListBySubjectIri);
	// the own prefix is the profile's: the snapshot must bind it to the own namespace, or an own term's stableId would name another IRI
	if (loaded.iriByPrefix[sourceProfile.ownPrefixName] !== sourceProfile.ownNamespaceIri) {
		return { problemText: `the snapshot binds the ontology's own prefix '${sourceProfile.ownPrefixName}:' to ${JSON.stringify(loaded.iriByPrefix[sourceProfile.ownPrefixName])}, not the own namespace <${sourceProfile.ownNamespaceIri}> (profile ownPrefixName, ownNamespaceIri)` };
	}
	const documentSegment = educoredmeontologyIdentity.documentFirstSegmentOf({ headerSubjectIri: headerSubjectIriByFileName[sourceProfile.versionIriFileName], ownNamespaceIri: sourceProfile.ownNamespaceIri });
	if (documentSegment.problemText !== undefined) {
		return documentSegment;
	}
	const headerSubjectIriList = Object.values(headerSubjectIriByFileName);

	// identity first: every subject's CURIE, so any edge can name its target
	const identityBySubjectIri = {};
	for (let subjectIndex = 0; subjectIndex < subjectIriList.length; subjectIndex++) {
		const subjectIri = subjectIriList[subjectIndex];
		const curieReading = educoredmeontologyIdentity.curieOf({ termIri: subjectIri, iriByPrefix: loaded.iriByPrefix });
		if (curieReading.problemText !== undefined) {
			return curieReading;
		}
		const isOwnTerm = subjectIri.startsWith(sourceProfile.ownNamespaceIri);
		// an own term is its CURIE; a borrowed term is educoredmeontology:borrowed/<its CURIE> (Phase 5b, amending D5)
		const stableIdReading = isOwnTerm ? { stableId: curieReading.curie } : educoredmeontologyIdentity.borrowedStableIdOf({ curie: curieReading.curie, prefixName: curieReading.prefixName, ownPrefixName: sourceProfile.ownPrefixName });
		if (stableIdReading.problemText !== undefined) {
			return stableIdReading;
		}
		const identity = { stableId: stableIdReading.stableId, curie: curieReading.curie, localName: curieReading.localName, isOwnTerm };
		if (isOwnTerm) {
			const isDocumentHeader = headerSubjectIriList.indexOf(subjectIri) !== -1;
			const documentSegmentProblem = isDocumentHeader ? undefined : educoredmeontologyIdentity.documentSegmentProblemOf({ stableId: identity.stableId, localName: identity.localName, documentFirstSegment: documentSegment.documentFirstSegment, documentAddressIri: headerSubjectIriByFileName[sourceProfile.versionIriFileName] });
			if (documentSegmentProblem !== undefined) {
				return { problemText: documentSegmentProblem };
			}
			// the address scheme now declares the ontology document's address, so the two published headers spell a reserved segment rightly; no other
			// subject does, not even a document header at another address (ontologyAddresses-121526, JOCULAR_EASEL ruling 7)
			const isSchemeReservedDocument = isDocumentHeader && sourceProfile.schemeReservedDocumentIriList.indexOf(subjectIri) !== -1;
			const namingProblem = isSchemeReservedDocument ? undefined : educoredmeontologyIdentity.namingProblemOf({ stableId: identity.stableId, localName: identity.localName, reservedFirstSegmentList, standardSource });
			if (namingProblem !== undefined) {
				return { problemText: namingProblem };
			}
		}
		identityBySubjectIri[subjectIri] = identity;
	}

	const nodeSpecList = [];
	const edgeSpecList = [];
	const usedCellSet = new Set();
	const readingBySubjectIri = {};
	const orderedSubjectIriList = subjectIriList.slice().sort((left, right) => compareText(identityBySubjectIri[left].stableId, identityBySubjectIri[right].stableId));
	for (let subjectIndex = 0; subjectIndex < orderedSubjectIriList.length; subjectIndex++) {
		const subjectIri = orderedSubjectIriList[subjectIndex];
		const statementList = statementListBySubjectIri[subjectIri];
		const subjectReading = subjectReadingOf({ subjectIri, statementList, sourceProfile });
		if (subjectReading.problemText !== undefined) {
			return subjectReading;
		}
		readingBySubjectIri[subjectIri] = subjectReading;
	}

	for (let subjectIndex = 0; subjectIndex < orderedSubjectIriList.length; subjectIndex++) {
		const subjectIri = orderedSubjectIriList[subjectIndex];
		const { stableId, localName, curie, isOwnTerm } = identityBySubjectIri[subjectIri];
		const subjectReading = readingBySubjectIri[subjectIri];
		const statementList = statementListBySubjectIri[subjectIri];
		const sourceFileName = sourceFileNameBySubjectIri[subjectIri];
		const valueListByCarriedName = {};
		const crossRefList = [];
		const termEdgeSpecList = [];
		const membershipSchemeIriList = [];
		for (let statementIndex = 0; statementIndex < statementList.length; statementIndex++) {
			const oneTriple = statementList[statementIndex];
			const { predicateIri, objectTerm, lineNumber } = oneTriple;
			if (predicateIri === sourceProfile.rdfTypePredicateIri) {
				continue;
			}
			if (predicateIri === sourceProfile.optionSetMembershipPredicateIri) {
				if (objectTerm.termKind !== TERM_KIND.IRI) {
					return { problemText: `<${subjectIri}> <${predicateIri}> has a ${objectTerm.termKind} object (line ${lineNumber}); a concept is in a scheme named by IRI` };
				}
				membershipSchemeIriList.push(objectTerm.iri);
				continue;
			}
			const disposition = sourceProfile.predicateDispositionByIri[predicateIri];
			if (disposition === undefined) {
				return { problemText: `<${subjectIri}> states <${predicateIri}> (line ${lineNumber}, ${sourceFileName}), a predicate the profile does not read (predicateDispositionByIri): an unread property is refused, never dropped` };
			}
			if (objectTerm.termKind === TERM_KIND.LITERAL) {
				if (disposition.literal === undefined) {
					return { problemText: `<${subjectIri}> <${predicateIri}> has a literal object (line ${lineNumber}), where the profile reads ${JSON.stringify(Object.keys(disposition))}` };
				}
				const literalProblem = literalProblemOf({ subjectIri, oneTriple, literalDisposition: disposition.literal });
				if (literalProblem !== undefined) {
					return { problemText: literalProblem };
				}
				valueListByCarriedName[disposition.literal.carriedName] = (valueListByCarriedName[disposition.literal.carriedName] || []).concat([objectTerm.lexicalForm]);
				continue;
			}
			if (objectTerm.termKind === TERM_KIND.BLANK_NODE) {
				if (disposition.list === undefined) {
					return { problemText: `<${subjectIri}> <${predicateIri}> has a blank-node (list) object (line ${lineNumber}), where the profile reads ${JSON.stringify(Object.keys(disposition))}` };
				}
				const listReading = listItemIriListOf({ headCellKey: blankNodeKeyOf({ sourceFileName, blankNodeLabel: objectTerm.blankNodeLabel }), cellStatementListByKey, sourceProfile, usedCellSet });
				if (listReading.problemText !== undefined) {
					return { problemText: `<${subjectIri}> <${predicateIri}> (line ${lineNumber}): ${listReading.problemText}` };
				}
				valueListByCarriedName[disposition.list.carriedName] = (valueListByCarriedName[disposition.list.carriedName] || []).concat([JSON.stringify(listReading.itemIriList)]);
				continue;
			}
			if (disposition.iri === undefined) {
				return { problemText: `<${subjectIri}> <${predicateIri}> has an IRI object <${objectTerm.iri}> (line ${lineNumber}), where the profile reads ${JSON.stringify(Object.keys(disposition))}` };
			}
			const isMinted = identityBySubjectIri[objectTerm.iri] !== undefined;
			const { objectReading } = disposition.iri;
			if (isMinted && objectReading === OBJECT_READING.CROSS_REF) {
				return { problemText: `<${subjectIri}> <${predicateIri}> <${objectTerm.iri}> (line ${lineNumber}) names a term this snapshot states, but the profile reads this predicate only toward another vocabulary's IRI (crossRef)` };
			}
			if (!isMinted && objectReading === OBJECT_READING.NATIVE_EDGE) {
				return { problemText: `<${subjectIri}> <${predicateIri}> <${objectTerm.iri}> (line ${lineNumber}) names a term no subject of the snapshot defines: a dangling target is refused, never minted` };
			}
			if (!isMinted) {
				crossRefList.push({ raw: objectTerm.iri, locator: predicateIri });
				continue;
			}
			if (EDGE_TYPES[disposition.iri.edgeType] === undefined) {
				return { problemText: `the profile's disposition for <${predicateIri}> names edge type ${JSON.stringify(disposition.iri.edgeType)}, which EDGE_TYPES does not hold` };
			}
			termEdgeSpecList.push({
				edgeType: EDGE_TYPES[disposition.iri.edgeType],
				fromStableId: stableId,
				toStableId: identityBySubjectIri[objectTerm.iri].stableId,
				edgeContext: `${stableId}-${disposition.iri.edgeType}->${identityBySubjectIri[objectTerm.iri].stableId}`,
				...(disposition.iri.edgeLocator === undefined ? {} : { edgeProperties: { locator: disposition.iri.edgeLocator } }),
			});
		}

		// each carried value: 'one' at most once, 'many' as a sorted JSON array; a list predicate at most once per subject
		const carriedProperties = {};
		const carriedNameList = Object.keys(valueListByCarriedName).sort(compareText);
		for (let carriedIndex = 0; carriedIndex < carriedNameList.length; carriedIndex++) {
			const carriedName = carriedNameList[carriedIndex];
			const valueList = valueListByCarriedName[carriedName];
			const literalDisposition = (Object.values(sourceProfile.predicateDispositionByIri).find((oneDisposition) => oneDisposition.literal !== undefined && oneDisposition.literal.carriedName === carriedName) || {}).literal;
			const isMany = literalDisposition !== undefined && literalDisposition.valueCount === VALUE_COUNT.MANY;
			if (!isMany && valueList.length > 1) {
				return { problemText: `<${subjectIri}> states ${carriedName} ${valueList.length} times, where the profile reads it once` };
			}
			if (literalDisposition !== undefined && literalDisposition.carriedAs === CARRIED_AS.INTEGER) {
				if (!INTEGER_LEXICAL_PATTERN.test(valueList[0])) {
					return { problemText: `<${subjectIri}> states ${carriedName} ${JSON.stringify(valueList[0])}, which is not a plain integer; the graph contract carries ${carriedName} as an INTEGER` };
				}
				carriedProperties[carriedName] = Number(valueList[0]);
				continue;
			}
			if (literalDisposition !== undefined && literalDisposition.carriedAs !== undefined) {
				return { problemText: `the profile's disposition for ${carriedName} names carriedAs ${JSON.stringify(literalDisposition.carriedAs)}; only ${JSON.stringify(Object.values(CARRIED_AS))} is read` };
			}
			carriedProperties[carriedName] = isMany ? JSON.stringify(valueList.slice().sort(compareText)) : valueList[0];
		}

		// the parent: a concept under its one scheme, a borrowed term under its file's header, every other on the root
		const isConcept = subjectReading.reading.role === DME_ROLES.OPTION_VALUE;
		if (!isConcept && membershipSchemeIriList.length > 0) {
			return { problemText: `<${subjectIri}> (${subjectReading.reading.role}) states <${sourceProfile.optionSetMembershipPredicateIri}>, which only a concept may` };
		}
		let parentStableId = rootStableId;
		let owningName;
		if (isConcept) {
			const schemeIri = membershipSchemeIriList[0];
			if (membershipSchemeIriList.length !== 1 || readingBySubjectIri[schemeIri] === undefined || readingBySubjectIri[schemeIri].reading.role !== DME_ROLES.OPTION_SET) {
				return { problemText: `the concept <${subjectIri}> is in ${JSON.stringify(membershipSchemeIriList)}; a concept is in exactly one concept scheme this snapshot states` };
			}
			parentStableId = identityBySubjectIri[schemeIri].stableId;
			owningName = identityBySubjectIri[schemeIri].localName;
		}
		if (subjectReading.isBorrowed) {
			if (headerSubjectIriByFileName[sourceFileName] === undefined) {
				return { problemText: `the borrowed term <${subjectIri}> is stated in ${sourceFileName}, which has no header to carry it (D6)` };
			}
			parentStableId = identityBySubjectIri[headerSubjectIriByFileName[sourceFileName]].stableId;
		}
		const { description, ...otherCarriedProperties } = carriedProperties;
		nodeSpecList.push({
			role: subjectReading.reading.role,
			perStandardLabel: subjectReading.reading.perStandardLabel,
			stableId,
			name: localName,
			description,
			structural: { parentId: parentStableId, path: stableId, ...(owningName === undefined ? {} : { owningName }) },
			carriedProperties: {
				[TERM_IRI_PROPERTY_NAME]: subjectIri,
				...(isOwnTerm ? {} : { [TERM_CURIE_PROPERTY_NAME]: curie }),
				[RDF_TYPE_LIST_PROPERTY_NAME]: JSON.stringify(subjectReading.rdfTypeIriList),
				[SOURCE_FILE_NAME_PROPERTY_NAME]: sourceFileName,
				...otherCarriedProperties,
				...(crossRefList.length === 0 ? {} : { [CROSS_REFS_PROPERTY_NAME]: JSON.stringify(crossRefList.slice().sort((left, right) => compareText(`${left.locator} ${left.raw}`, `${right.locator} ${right.raw}`))) }),
			},
			isConcept,
			origin: `${sourceFileName} subject <${subjectIri}>`,
		});
		if (!isConcept) {
			const owningEdgeType = subjectReading.isBorrowed ? EDGE_TYPES.HAS_SUPPORT : rootOwnershipEdgeTypeFor(subjectReading.reading.role);
			edgeSpecList.push({ edgeType: owningEdgeType, fromStableId: parentStableId, toStableId: stableId, edgeContext: `${parentStableId}->${stableId}` });
		}
		termEdgeSpecList.forEach((oneEdgeSpec) => edgeSpecList.push(oneEdgeSpec));
	}
	const unusedCellKey = Object.keys(cellStatementListByKey).sort(compareText).find((cellKey) => !usedCellSet.has(cellKey));
	if (unusedCellKey !== undefined) {
		return { problemText: `blank node ${unusedCellKey} is no list any statement uses: every blank node of the snapshot is a cell of a list object` };
	}
	return { nodeSpecList, edgeSpecList };
};

// emitContractGraph — the plan, refused once at this boundary if it names a problem, else minted through the kit. Concepts are minted
// last, through emitOptionValue (node and HAS_VALUE edge), so their scheme exists first.
// WHY A THROW HERE (the DCMI and SCD walks' reason): the hook contract is synchronous and offers no error channel; its declared
// refusal path is a thrown named Error, which the framework's one adapter turns into the forge callback's error string.
const emitContractGraph = ({ loaded, reservedFirstSegmentList, sourceProfile, standardSource, kit }) => {
	const plan = graphPlanOf({ loaded, reservedFirstSegmentList, sourceProfile, rootStableId: kit.rootStableId, standardSource });
	if (plan.problemText !== undefined) {
		throw refuse.byName({ moduleName, what: plan.problemText, where: 'the snapshot: a source fault is reported to the Turtle\'s author, never repaired here' });
	}
	plan.nodeSpecList.filter((oneSpec) => !oneSpec.isConcept).forEach(({ role, perStandardLabel, stableId, name, description, structural, carriedProperties, origin }) =>
		kit.makeNode({ role, perStandardLabel, stableId, name, ...(description === undefined ? {} : { description }), structural, carriedProperties, origin }));
	plan.nodeSpecList.filter((oneSpec) => oneSpec.isConcept).forEach(({ perStandardLabel, stableId, name, description, structural, carriedProperties, origin }) =>
		kit.emitOptionValue({ optionSetStableId: structural.parentId, optionValueStableId: stableId, perStandardLabel, name, ...(description === undefined ? {} : { description }), path: structural.path, owningName: structural.owningName, carriedProperties, edgeContext: `${structural.parentId}->${stableId}`, origin }));
	plan.edgeSpecList.forEach((oneEdgeSpec) => kit.addEdge(oneEdgeSpec));
	return { nodes: kit.nodes, edges: kit.edges, stats: kit.stats };
};

module.exports = { emitContractGraph, graphPlanOf, moduleName };
