'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// dctermsWalk.js — the H3 walk for the DCMI Metadata Terms forge (odite P1b; DESIGN-dctermsForge-113026 §4, SURVEY-P1b Q2). PURE.
//
// TWO STAGES, so that nothing here throws as control flow (the SCD walk's form, AMENDMENT 1 item 9):
//   graphPlanOf        reads the loader's statements and the profile (lib/dctermsSourceProfile.json) and returns the whole graph as a
//                      PLAN, or the first problem as text. Every rule is a pure check returning text; nothing throws.
//   emitContractGraph  refuses ONCE, at its boundary, if the plan names a problem (a thrown named Error is the framework's one sanctioned
//                      refusal channel for the pure layer, SPEC §3.3), else mints the plan through the kit.
//
// THE MODEL (identity: lib/dctermsIdentity.js; every term hangs from the root, because DCMI states almost no domains):
//   DmeClass / DmeProperty / DmeSupport   one per native subject, its role from the ONE role-deciding rdf:type it carries
//   SUBPROPERTY_OF, SUBCLASS_OF          rdfs:subPropertyOf / rdfs:subClassOf to a native term
//   REFERENCES                           dcam:rangeIncludes / dcam:domainIncludes to a native term (locator = the predicate IRI)
//   crossRefs                            every IRI-valued statement to ANOTHER vocabulary, { raw, locator } verbatim (FBB-001)
// CARRIED VERBATIM: label, description (rdfs:comment), usageNote (dcterms:description), issued, isDefinedBy, rdfTypeList.
//
// THE RULES (each a problem by name, never a repair): every predicate has a disposition in the profile (an unread predicate is
// REFUSED, the P1 lesson); every rdf:type is role-deciding or carried-only; exactly one role decides; a single-valued disposition
// is stated once (exactlyOne / atMostOne); a literal has the disposition's language or datatype; a native target names a subject
// of the source; a native-only reading never meets a foreign object and vice versa; the namespace node states only what the
// profile omits by declaration (its three statements; a new forge's root carries no extra property, ruling B 2026-12-03); a native
// target the source does not define is REFUSED unless the profile's erratumList pins that exact triple (E1; ruling A 2026-12-03),
// and then it mints no edge and the subject carries sourceErratum; a declared erratum the snapshot does not state exactly once is refused.

const path = require('path');
const { DME_ROLES, EDGE_TYPES, rootOwnershipEdgeTypeFor } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'refuse'));
const dctermsIdentity = require('./dctermsIdentity');
const { TERM_KIND } = require('./nTriplesLoader');

// the carried name that is makeNode's own description slot, not a carried property
const DESCRIPTION_CARRIED_NAME = 'description';
const RDF_TYPE_LIST_PROPERTY_NAME = 'rdfTypeList';
const CROSS_REFS_PROPERTY_NAME = 'crossRefs';
const SOURCE_ERRATUM_PROPERTY_NAME = 'sourceErratum';
const DISPOSITION_KIND = Object.freeze({ LITERAL: 'literal', IRI_PROPERTY: 'iriProperty', NATIVE_EDGE_OR_CROSS_REF: 'nativeEdgeOrCrossRef', FOREIGN_CROSS_REF: 'foreignCrossRef' });
const CARDINALITY_LIMIT_BY_NAME = Object.freeze({ exactlyOne: Object.freeze({ least: 1, most: 1 }), atMostOne: Object.freeze({ least: 0, most: 1 }) });

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

// literalProblemOf — a literal statement against its disposition's language or datatype, or undefined
const literalProblemOf = ({ subjectIri, predicateIri, objectTerm, disposition }) => {
	if (objectTerm.termKind !== TERM_KIND.LITERAL) {
		return `<${subjectIri}> <${predicateIri}> has an IRI object <${objectTerm.iri}>, where the profile reads a literal (${disposition.carriedName})`;
	}
	if (disposition.languageTag !== undefined && objectTerm.languageTag !== disposition.languageTag) {
		return `<${subjectIri}> <${predicateIri}> has a literal of language ${JSON.stringify(objectTerm.languageTag)} / datatype ${JSON.stringify(objectTerm.datatypeIri)}, where the profile reads @${disposition.languageTag}`;
	}
	if (disposition.datatypeIri !== undefined && objectTerm.datatypeIri !== disposition.datatypeIri) {
		return `<${subjectIri}> <${predicateIri}> has a literal of datatype ${JSON.stringify(objectTerm.datatypeIri)} / language ${JSON.stringify(objectTerm.languageTag)}, where the profile reads <${disposition.datatypeIri}>`;
	}
	return undefined;
};

// termReadingOf — one term's role and label from its rdf:type statements: { termReading, rdfTypeIriList } | { problemText }
const termReadingOf = ({ subjectIri, statementList, sourceProfile }) => {
	const typeStatementList = statementList.filter((oneStatement) => oneStatement.predicateIri === sourceProfile.rdfTypePredicateIri);
	const iriLessType = typeStatementList.find((oneStatement) => oneStatement.objectTerm.termKind !== TERM_KIND.IRI);
	if (iriLessType !== undefined) {
		return { problemText: `<${subjectIri}> has an rdf:type that is not an IRI (line ${iriLessType.lineNumber})` };
	}
	const rdfTypeIriList = typeStatementList.map((oneStatement) => oneStatement.objectTerm.iri).sort(compareText);
	const unreadTypeIri = rdfTypeIriList.find((typeIri) => sourceProfile.termReadingByTypeIri[typeIri] === undefined && sourceProfile.carriedOnlyTypeIriList.indexOf(typeIri) === -1);
	if (unreadTypeIri !== undefined) {
		return { problemText: `<${subjectIri}> has rdf:type <${unreadTypeIri}>, a type the profile neither maps to a role nor carries (termReadingByTypeIri, carriedOnlyTypeIriList): refused, never guessed` };
	}
	const decidingTypeIriList = rdfTypeIriList.filter((typeIri) => sourceProfile.termReadingByTypeIri[typeIri] !== undefined);
	if (decidingTypeIriList.length !== 1) {
		return { problemText: `<${subjectIri}> has ${decidingTypeIriList.length} role-deciding rdf:type(s) ${JSON.stringify(decidingTypeIriList)} among ${JSON.stringify(rdfTypeIriList)}; a term takes its role from exactly one (termReadingByTypeIri)` };
	}
	return { termReading: sourceProfile.termReadingByTypeIri[decidingTypeIriList[0]], rdfTypeIriList };
};

// graphPlanOf — the plan of one loaded snapshot: { nodeSpecList, edgeSpecList } | { problemText }
const graphPlanOf = ({ loaded, sourceProfile, rootStableId }) => {
	const { statementListBySubjectIri, subjectIriList } = loaded;
	if (sourceProfile.nativeNamespaceIri !== dctermsIdentity.NAMESPACE_IRI || rootStableId !== dctermsIdentity.ROOT_STABLE_ID) {
		return { problemText: `the profile's nativeNamespaceIri ${sourceProfile.nativeNamespaceIri} and the root ${rootStableId} must both be the identity rule's ${dctermsIdentity.NAMESPACE_IRI}` };
	}
	const nodeSpecList = [];
	const edgeSpecList = [];
	const subjectIriSet = new Set(subjectIriList);
	// each declared erratum (README_ERRATA.md) is pinned to its exact triple: met exactly once, or the snapshot no longer states it
	const erratumByTripleText = sourceProfile.erratumList.reduce((byTripleText, oneErratum) => ({ ...byTripleText, [`${oneErratum.subjectIri} ${oneErratum.predicateIri} ${oneErratum.objectIri}`]: oneErratum }), {});
	const metErratumIdList = [];

	// the namespace node: it may state only what the profile omits by declaration
	const rootStatementList = statementListBySubjectIri[rootStableId] || [];
	const unomittedRootStatement = rootStatementList.find((oneStatement) => sourceProfile.rootOmittedPredicateIriList.indexOf(oneStatement.predicateIri) === -1);
	if (unomittedRootStatement !== undefined) {
		return { problemText: `the namespace node states <${unomittedRootStatement.predicateIri}> (line ${unomittedRootStatement.lineNumber}), which the profile neither reads nor omits by declaration (rootOmittedPredicateIriList); the root carries no extra property` };
	}

	const termSubjectIriList = subjectIriList.filter((subjectIri) => subjectIri !== rootStableId).sort(compareText);
	for (let subjectIndex = 0; subjectIndex < termSubjectIriList.length; subjectIndex++) {
		const subjectIri = termSubjectIriList[subjectIndex];
		const identity = dctermsIdentity.termIdentityOf({ subjectIri });
		if (identity.problemText !== undefined) {
			return identity;
		}
		const statementList = statementListBySubjectIri[subjectIri];
		const reading = termReadingOf({ subjectIri, statementList, sourceProfile });
		if (reading.problemText !== undefined) {
			return reading;
		}
		const carriedValueListByName = {};
		const crossRefList = [];
		const termEdgeSpecList = [];
		const erratumIdList = [];
		for (let statementIndex = 0; statementIndex < statementList.length; statementIndex++) {
			const { predicateIri, objectTerm, lineNumber } = statementList[statementIndex];
			if (predicateIri === sourceProfile.rdfTypePredicateIri) {
				continue;
			}
			const disposition = sourceProfile.predicateDispositionByIri[predicateIri];
			if (disposition === undefined) {
				return { problemText: `<${subjectIri}> states <${predicateIri}> (line ${lineNumber}), a predicate the profile does not read (predicateDispositionByIri): an unread property is refused, never dropped` };
			}
			if (disposition.dispositionKind === DISPOSITION_KIND.LITERAL) {
				const literalProblem = literalProblemOf({ subjectIri, predicateIri, objectTerm, disposition });
				if (literalProblem !== undefined) {
					return { problemText: `${literalProblem} (line ${lineNumber})` };
				}
				carriedValueListByName[disposition.carriedName] = (carriedValueListByName[disposition.carriedName] || []).concat([objectTerm.lexicalForm]);
				continue;
			}
			if (objectTerm.termKind !== TERM_KIND.IRI) {
				return { problemText: `<${subjectIri}> <${predicateIri}> has a literal object (line ${lineNumber}), where the profile reads an IRI (${disposition.dispositionKind})` };
			}
			const isNativeObject = dctermsIdentity.isNativeIri(objectTerm.iri);
			if (disposition.dispositionKind === DISPOSITION_KIND.IRI_PROPERTY) {
				carriedValueListByName[disposition.carriedName] = (carriedValueListByName[disposition.carriedName] || []).concat([objectTerm.iri]);
				continue;
			}
			if (disposition.dispositionKind === DISPOSITION_KIND.FOREIGN_CROSS_REF && isNativeObject) {
				return { problemText: `<${subjectIri}> <${predicateIri}> <${objectTerm.iri}> (line ${lineNumber}) names a dcterms term, but the profile reads this predicate only toward another vocabulary (foreignCrossRef); a native reading needs a declared edge` };
			}
			if (!isNativeObject) {
				crossRefList.push({ raw: objectTerm.iri, locator: predicateIri });
				continue;
			}
			if (disposition.dispositionKind !== DISPOSITION_KIND.NATIVE_EDGE_OR_CROSS_REF || EDGE_TYPES[disposition.edgeType] === undefined) {
				return { problemText: `the profile's disposition for <${predicateIri}> is ${JSON.stringify(disposition)}, which names no reading for a native object` };
			}
			const erratum = erratumByTripleText[`${subjectIri} ${predicateIri} ${objectTerm.iri}`];
			if (erratum !== undefined) {
				metErratumIdList.push(erratum.erratumId);
				erratumIdList.push(erratum.erratumId);
				continue;
			}
			if (!subjectIriSet.has(objectTerm.iri) || objectTerm.iri === rootStableId) {
				return { problemText: `<${subjectIri}> <${predicateIri}> <${objectTerm.iri}> (line ${lineNumber}) names a dcterms term the source does not define: a dangling target is refused, never minted` };
			}
			termEdgeSpecList.push({
				edgeType: EDGE_TYPES[disposition.edgeType],
				fromStableId: identity.stableId,
				toStableId: objectTerm.iri,
				edgeContext: `${identity.localName}-${disposition.edgeType}->${objectTerm.iri.slice(dctermsIdentity.NAMESPACE_IRI.length)}`,
				...(disposition.edgeLocator === undefined ? {} : { edgeProperties: { locator: disposition.edgeLocator } }),
			});
		}
		// cardinality, per carried name (every disposition that names a carriedName states one)
		const dispositionList = Object.keys(sourceProfile.predicateDispositionByIri).map((predicateIri) => ({ predicateIri, ...sourceProfile.predicateDispositionByIri[predicateIri] })).filter((oneDisposition) => oneDisposition.carriedName !== undefined);
		const cardinalityBreach = dispositionList.find((oneDisposition) => {
			const limit = CARDINALITY_LIMIT_BY_NAME[oneDisposition.cardinality];
			const statedCount = (carriedValueListByName[oneDisposition.carriedName] || []).length;
			return limit === undefined || statedCount < limit.least || statedCount > limit.most;
		});
		if (cardinalityBreach !== undefined) {
			return { problemText: `<${subjectIri}> states <${cardinalityBreach.predicateIri}> ${(carriedValueListByName[cardinalityBreach.carriedName] || []).length} time(s), where the profile's cardinality is ${JSON.stringify(cardinalityBreach.cardinality)}` };
		}
		const carriedProperties = Object.keys(carriedValueListByName)
			.filter((carriedName) => carriedName !== DESCRIPTION_CARRIED_NAME)
			.sort(compareText)
			.reduce((carried, carriedName) => ({ ...carried, [carriedName]: carriedValueListByName[carriedName][0] }), {});
		const sortedCrossRefList = crossRefList.slice().sort((left, right) => compareText(`${left.locator} ${left.raw}`, `${right.locator} ${right.raw}`));
		nodeSpecList.push({
			role: reading.termReading.role,
			perStandardLabel: reading.termReading.perStandardLabel,
			stableId: identity.stableId,
			name: identity.localName,
			description: carriedValueListByName[DESCRIPTION_CARRIED_NAME][0],
			structural: { parentId: rootStableId, path: identity.localName },
			carriedProperties: {
				...carriedProperties,
				[RDF_TYPE_LIST_PROPERTY_NAME]: JSON.stringify(reading.rdfTypeIriList),
				...(sortedCrossRefList.length === 0 ? {} : { [CROSS_REFS_PROPERTY_NAME]: JSON.stringify(sortedCrossRefList) }),
				...(erratumIdList.length === 0 ? {} : { [SOURCE_ERRATUM_PROPERTY_NAME]: erratumIdList.slice().sort(compareText).join(',') }),
			},
			origin: `${loaded.sourceFileName} subject <${subjectIri}>`,
		});
		edgeSpecList.push({ edgeType: rootOwnershipEdgeTypeFor(reading.termReading.role), fromStableId: rootStableId, toStableId: identity.stableId, edgeContext: `root->${identity.localName}` });
		termEdgeSpecList.forEach((oneEdgeSpec) => edgeSpecList.push(oneEdgeSpec));
	}
	const unmetErratum = sourceProfile.erratumList.find((oneErratum) => metErratumIdList.filter((erratumId) => erratumId === oneErratum.erratumId).length !== 1);
	if (unmetErratum !== undefined) {
		return { problemText: `erratum ${unmetErratum.erratumId} (<${unmetErratum.subjectIri}> <${unmetErratum.predicateIri}> <${unmetErratum.objectIri}>) is stated ${metErratumIdList.filter((erratumId) => erratumId === unmetErratum.erratumId).length} time(s) by this snapshot, where it is declared once: re-measure the errata for a new snapshot (README_ERRATA.md)` };
	}
	return { nodeSpecList, edgeSpecList };
};

// emitContractGraph — the H3 walk: the plan, refused once at this boundary if it names a problem, else minted through the kit.
// WHY A THROW HERE (the SCD walk's reason): the hook contract is synchronous and offers no error channel; its declared refusal path is
// a thrown named Error, which the framework's one adapter turns into the forge callback's error string. A single, terminal refusal.
const emitContractGraph = ({ loaded, sourceProfile, kit }) => {
	const plan = graphPlanOf({ loaded, sourceProfile, rootStableId: kit.rootStableId });
	if (plan.problemText !== undefined) {
		throw refuse.byName({ moduleName, what: plan.problemText, where: `snapshot ${loaded.snapshotKey}, ${loaded.sourceFileName}: a source fault is reported, never repaired` });
	}
	plan.nodeSpecList.forEach(({ role, perStandardLabel, stableId, name, description, structural, carriedProperties, origin }) => kit.makeNode({ role, perStandardLabel, stableId, name, description, structural, carriedProperties, origin }));
	plan.edgeSpecList.forEach((oneEdgeSpec) => kit.addEdge(oneEdgeSpec));
	return { nodes: kit.nodes, edges: kit.edges, stats: kit.stats };
};

module.exports = { emitContractGraph, graphPlanOf, moduleName };
