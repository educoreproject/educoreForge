'use strict';

// viewRule.js — the view rule built from the ontology's annotations (graph-view, ontology forge Phase 5). PURE and synchronous:
// every function RETURNS { refusalText } or its result, never throws. README.md states the rule in words; this file is that
// statement made executable, and it holds no label, edge type, property name or address template of its own.
//
//   viewRuleOf({ ontologyFacts, annotationVocabulary, supplement }) → { refusalText } | viewRule
//     ontologyFacts         lib/ontologyFacts.js
//     annotationVocabulary  annotationVocabulary.json (the annotations the module can turn into a rule)
//     supplement            the parsed viewRuleSupplement-<version>.json for this ontology version, or null when there is
//                           none for it (a row that needs a fact neither the Turtle nor a supplement states is refused)
//   viewRule: { rowList, rowOf(curieOrIri), iriOf(curie), elementRoleClassRowList, notationMemberRowList, placeholderByName,
//               viewAddressEncoding, rolePropertyName, summary, activeShapeIriList, termUseList, curieOf, versionIri }
//
// THE ROWS: one per term an active shape uses (the shape walk), plus every class an address needs that no shape names: the
// range of a used property (through rdfs:subPropertyOf) when that range has an address rule, or, when it has none, those of
// its subclasses that do. On 0.4 that is 71 + 4 = 75.

const VIEW_ADDRESS_PART_PATTERN = /\{([A-Za-z][A-Za-z0-9]*)\}/g;
const PLACEHOLDER_PATTERN = /^(\{[A-Z]+\})=([A-Za-z][A-Za-z0-9]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;
const ADDRESS_PART_PATTERN = /^([A-Za-z][A-Za-z0-9]*)=(?:([A-Za-z][A-Za-z0-9]*)\.)?([A-Za-z_][A-Za-z0-9_]*)$/;
const HASH_PART_NAME = 'sha256';

const refusal = (refusalText) => ({ refusalText: `graph-view REFUSED: ${refusalText}` });

// the annotations of one term, by local name, with the supplement's (marked) where the Turtle states none
const annotationReaderOf = ({ ontologyFacts, vocabularyByLocalName, supplementAnnotationByIri }) => (iri) => {
	const facts = ontologyFacts.termFactsByIri[iri];
	const textListByLocalName = {};
	(facts ? facts.annotationList : []).forEach((oneAnnotation) => {
		const localName = oneAnnotation.propertyIri.slice(ontologyFacts.ownNamespaceIri.length);
		textListByLocalName[localName] = (textListByLocalName[localName] || []).concat([oneAnnotation.text]);
	});
	const suppliedByLocalName = supplementAnnotationByIri[iri] || {};
	const suppliedLocalNameList = Object.keys(suppliedByLocalName).filter((localName) => textListByLocalName[localName] === undefined);
	suppliedLocalNameList.forEach((localName) => {
		textListByLocalName[localName] = [suppliedByLocalName[localName]];
	});
	return {
		listOf: (localName) => textListByLocalName[localName] || [],
		oneOf: (localName) => (textListByLocalName[localName] || [])[0],
		has: (localName) => textListByLocalName[localName] !== undefined,
		suppliedLocalNameList,
		vocabularyByLocalName,
	};
};

const vocabularyRefusalOf = ({ ontologyFacts, vocabularyByLocalName }) => {
	for (const oneFacts of Object.values(ontologyFacts.termFactsByIri)) {
		for (const oneAnnotation of oneFacts.annotationList) {
			const localName = oneAnnotation.propertyIri.slice(ontologyFacts.ownNamespaceIri.length);
			const vocabularyEntry = vocabularyByLocalName[localName];
			if (vocabularyEntry === undefined) {
				return refusal(`${oneFacts.curie} carries ${ontologyFacts.curieOf(oneAnnotation.propertyIri)} (line ${oneAnnotation.lineNumber}), an annotation this module cannot turn into a rule (annotationVocabulary.json lists those it can)`);
			}
			if (vocabularyEntry.valueKind !== oneAnnotation.termKind) {
				return refusal(`${oneFacts.curie} ${ontologyFacts.curieOf(oneAnnotation.propertyIri)} has a ${oneAnnotation.termKind} value; this module reads it only as ${vocabularyEntry.valueKind}`);
			}
			if (Array.isArray(vocabularyEntry.closedValueList) && vocabularyEntry.closedValueList.indexOf(oneAnnotation.text) === -1) {
				return refusal(`${oneFacts.curie} ${ontologyFacts.curieOf(oneAnnotation.propertyIri)} ${JSON.stringify(oneAnnotation.text)} (line ${oneAnnotation.lineNumber}) is none of the values this module knows: ${vocabularyEntry.closedValueList.join(', ')}`);
			}
		}
	}
	return undefined;
};

const supplementOf = ({ ontologyFacts, supplement, expandCurie }) => {
	const empty = { annotationByIri: {}, factByRowIri: {}, hashInputSourceByName: undefined, rolePropertyName: undefined, factList: [] };
	if (supplement === null) {
		return empty;
	}
	if (!supplement || supplement.ontologyVersionIri !== ontologyFacts.versionIri || !Array.isArray(supplement.supplementFactList)) {
		return refusal(`the supplement is for ${JSON.stringify(supplement && supplement.ontologyVersionIri)}, not this ontology's version ${ontologyFacts.versionIri}, or has no supplementFactList`);
	}
	const built = { ...empty, factList: supplement.supplementFactList };
	for (const oneFact of supplement.supplementFactList) {
		if (typeof oneFact.fact !== 'string' || oneFact.fact.length < 40 || typeof oneFact.proposedAnnotation !== 'string' || oneFact.proposedAnnotation.length < 20 || !Array.isArray(oneFact.rowCurieList)) {
			return refusal(`supplement fact ${JSON.stringify(oneFact.factName)} needs a specific fact, the annotation that would carry it, and rowCurieList`);
		}
		oneFact.rowCurieList.forEach((rowCurie) => {
			built.factByRowIri[expandCurie(rowCurie)] = (built.factByRowIri[expandCurie(rowCurie)] || []).concat([oneFact.factName]);
		});
		if (oneFact.annotationByLocalName !== undefined) {
			for (const rowCurie of oneFact.rowCurieList) {
				const rowIri = expandCurie(rowCurie);
				const statedLocalName = Object.keys(oneFact.annotationByLocalName).find((localName) => (ontologyFacts.termFactsByIri[rowIri] || { annotationList: [] }).annotationList.some((oneAnnotation) => oneAnnotation.propertyIri === `${ontologyFacts.ownNamespaceIri}${localName}`));
				if (statedLocalName !== undefined) {
					return refusal(`supplement fact ${oneFact.factName} is stale: the Turtle now states ${rowCurie} ${statedLocalName}; delete the fact`);
				}
				built.annotationByIri[rowIri] = { ...oneFact.annotationByLocalName };
			}
		}
		if (oneFact.hashInputSourceByName !== undefined) {
			built.hashInputSourceByName = oneFact.hashInputSourceByName;
		}
		if (oneFact.rolePropertyName !== undefined) {
			built.rolePropertyName = oneFact.rolePropertyName;
		}
	}
	return built;
};

const viewRuleOf = ({ ontologyFacts, annotationVocabulary, supplement } = {}) => {
	if (!ontologyFacts || !annotationVocabulary || !Array.isArray(annotationVocabulary.annotationList) || supplement === undefined) {
		return refusal('viewRuleOf needs ontologyFacts, annotationVocabulary and supplement (null when this version has none); there is no default');
	}
	const own = ontologyFacts.ownNamespaceIri;
	const expandCurie = (curieText) => {
		const prefixMatch = /^([A-Za-z][A-Za-z0-9_-]*):(.*)$/.exec(curieText);
		return prefixMatch && ontologyFacts.iriByPrefix[prefixMatch[1]] !== undefined ? `${ontologyFacts.iriByPrefix[prefixMatch[1]]}${prefixMatch[2]}` : curieText;
	};
	const vocabularyByLocalName = {};
	annotationVocabulary.annotationList.forEach((oneEntry) => {
		vocabularyByLocalName[oneEntry.localName] = oneEntry;
	});
	const vocabularyRefusal = vocabularyRefusalOf({ ontologyFacts, vocabularyByLocalName });
	if (vocabularyRefusal) {
		return vocabularyRefusal;
	}
	const supplied = supplementOf({ ontologyFacts, supplement, expandCurie });
	if (supplied.refusalText) {
		return supplied;
	}
	const annotationsOf = annotationReaderOf({ ontologyFacts, vocabularyByLocalName, supplementAnnotationByIri: supplied.annotationByIri });
	const factsOf = (iri) => ontologyFacts.termFactsByIri[iri] || { iri, curie: ontologyFacts.curieOf(iri), typeIriList: [], rangeIriList: [], domainIriList: [], subClassOfIriList: [], subPropertyOfIriList: [], notationList: [], commentTextList: [], annotationList: [] };
	const curieOf = ontologyFacts.curieOf;

	// facts stated on the annotation properties themselves (the placeholder rule, the template encoding)
	const placeholderByName = {};
	for (const placeholderText of annotationsOf(`${own}graphEdgeType`).listOf('graphEdgeTypePlaceholder')) {
		const placeholderMatch = PLACEHOLDER_PATTERN.exec(placeholderText);
		if (!placeholderMatch) {
			return refusal(`edc:graphEdgeType edc:graphEdgeTypePlaceholder ${JSON.stringify(placeholderText)} is not {NAME}=Label.property`);
		}
		placeholderByName[placeholderMatch[1]] = { nodeLabel: placeholderMatch[2], propertyName: placeholderMatch[3] };
	}
	const viewAddressEncoding = annotationsOf(`${own}viewAddressTemplate`).oneOf('viewAddressEncoding');

	// the address rule of a class, or undefined when it has none of its own
	const ownAddressOf = (classIri) => {
		const annotations = annotationsOf(classIri);
		if (annotations.has('viewAddressTemplate')) {
			if (viewAddressEncoding === undefined) {
				return refusal(`${curieOf(classIri)} has a view address template, and the Turtle states no edc:viewAddressEncoding for templates`);
			}
			const template = annotations.oneOf('viewAddressTemplate');
			const partNameList = [...template.matchAll(VIEW_ADDRESS_PART_PATTERN)].map((oneMatch) => oneMatch[1]);
			if (partNameList.indexOf(HASH_PART_NAME) === -1) {
				return { addressRule: 'viewTemplate', template, partNameList, encoding: viewAddressEncoding };
			}
			const hashInputText = annotations.oneOf('viewAddressHashInput');
			if (hashInputText === undefined || partNameList.length !== 1) {
				return refusal(`${curieOf(classIri)}'s template ${template} holds {${HASH_PART_NAME}} and ${hashInputText === undefined ? 'states no edc:viewAddressHashInput' : 'other parts besides'}`);
			}
			const hashInputNameList = hashInputText.split(',');
			const sourceByName = supplied.hashInputSourceByName || {};
			const unresolvedName = hashInputNameList.find((inputName) => sourceByName[inputName] === undefined && factsOf(`${own}${inputName}`).typeIriList.length === 0);
			if (unresolvedName !== undefined) {
				return refusal(`${curieOf(classIri)} edc:viewAddressHashInput names ${JSON.stringify(unresolvedName)}, which is no property of the ontology and no supplement fact resolves`);
			}
			const hashInputList = hashInputNameList.map((inputName) => (sourceByName[inputName] ? { inputName, propertyIri: expandCurie(sourceByName[inputName].propertyCurie), readOn: sourceByName[inputName].readOn } : { inputName, propertyIri: `${own}${inputName}`, readOn: 'judgment' }));
			return { addressRule: 'viewTemplate', template, partNameList, encoding: viewAddressEncoding, hashInputList };
		}
		if (annotations.has('addressKind') && annotations.has('graphIriProperty')) {
			return { addressRule: 'storedIri', addressKind: annotations.oneOf('addressKind'), iriPropertyName: annotations.oneOf('graphIriProperty') };
		}
		if (annotations.has('addressKind') && annotations.has('addressPart')) {
			const partSourceList = [];
			for (const partText of annotations.listOf('addressPart')) {
				const partMatch = ADDRESS_PART_PATTERN.exec(partText);
				if (!partMatch) {
					return refusal(`${curieOf(classIri)} edc:addressPart ${JSON.stringify(partText)} is not part=property or part=Label.property`);
				}
				partSourceList.push({ partName: partMatch[1], nodeLabel: partMatch[2], propertyName: partMatch[3] });
			}
			return { addressRule: 'mintParts', addressKind: annotations.oneOf('addressKind'), partSourceList };
		}
		if (annotations.has('addressKind')) {
			return { addressRule: 'mintStored', addressKind: annotations.oneOf('addressKind') };
		}
		return undefined;
	};
	const superclassAddressOf = (classIri, seenSet = new Set()) => {
		for (const superIri of factsOf(classIri).subClassOfIriList) {
			if (seenSet.has(superIri)) {
				continue;
			}
			seenSet.add(superIri);
			const superAddress = ownAddressOf(superIri);
			if (superAddress !== undefined) {
				return superAddress.refusalText ? superAddress : { ...superAddress, fromClassIri: superIri };
			}
			const higher = superclassAddressOf(superIri, seenSet);
			if (higher !== undefined) {
				return higher;
			}
		}
		return undefined;
	};
	const rangeOf = (propertyIri, seenSet = new Set()) => {
		const facts = factsOf(propertyIri);
		if (facts.rangeIriList.length > 0) {
			return facts.rangeIriList[0];
		}
		const superIri = facts.subPropertyOfIriList.find((oneIri) => !seenSet.has(oneIri));
		return superIri === undefined ? undefined : rangeOf(superIri, new Set([...seenSet, superIri]));
	};
	const subclassIriListOf = (classIri) => Object.values(ontologyFacts.termFactsByIri).filter((oneFacts) => oneFacts.subClassOfIriList.indexOf(classIri) !== -1).sort((left, right) => left.firstLineNumber - right.firstLineNumber).map((oneFacts) => oneFacts.iri);

	// the rule's terms: every used term, then each class an address needs that no shape names
	const ruleTermIriList = ontologyFacts.termUseList.map((oneUse) => oneUse.iri);
	const addTerm = (iri) => {
		if (ruleTermIriList.indexOf(iri) === -1) {
			ruleTermIriList.push(iri);
		}
	};
	ontologyFacts.termUseList.filter((oneUse) => oneUse.termKind === 'property').forEach((oneUse) => {
		const rangeIri = rangeOf(oneUse.iri);
		if (rangeIri === undefined || factsOf(rangeIri).typeIriList.length === 0) {
			return;
		}
		if (ownAddressOf(rangeIri) !== undefined) {
			addTerm(rangeIri);
			return;
		}
		subclassIriListOf(rangeIri).filter((subclassIri) => ownAddressOf(subclassIri) !== undefined).forEach(addTerm);
	});

	const classRowOf = (iri) => {
		const annotations = annotationsOf(iri);
		const addressOrUndefined = ownAddressOf(iri) || superclassAddressOf(iri);
		if (addressOrUndefined && addressOrUndefined.refusalText) {
			return addressOrUndefined;
		}
		if (annotations.has('graphDerivedFromEdgeType')) {
			return { carrier: { carrierKind: 'derived', derivedFromEdgeTypeList: annotations.listOf('graphDerivedFromEdgeType') }, address: addressOrUndefined };
		}
		if (annotations.has('graphEdgeType')) {
			return { carrier: { carrierKind: 'edge', edgeTypeList: annotations.listOf('graphEdgeType') }, address: addressOrUndefined };
		}
		if (annotations.has('graphRoleValue')) {
			return { carrier: { carrierKind: 'nodeRoleValue', roleValue: annotations.oneOf('graphRoleValue') }, address: addressOrUndefined };
		}
		if (annotations.has('graphLabel')) {
			const nodeLabelList = annotations.listOf('graphLabel');
			if (nodeLabelList.length === 1) {
				return { carrier: { carrierKind: 'nodeLabel', nodeLabel: nodeLabelList[0], nameProperty: annotations.oneOf('graphNameProperty') }, address: addressOrUndefined };
			}
			// two labels carry one individual: the record is the label an address part names (Label.property)
			const namedLabelList = nodeLabelList.filter((nodeLabel) => Object.values(ontologyFacts.termFactsByIri).some((oneFacts) => oneFacts.annotationList.some((oneAnnotation) => oneAnnotation.propertyIri === `${own}addressPart` && oneAnnotation.text.indexOf(`=${nodeLabel}.`) !== -1)));
			if (namedLabelList.length !== 1 || !annotations.has('graphJoinEdgeType')) {
				return refusal(`${curieOf(iri)} is carried by ${nodeLabelList.length} labels (${nodeLabelList.join(', ')}); exactly one must be named by an edc:addressPart as Label.property, and edc:graphJoinEdgeType must join them`);
			}
			return { carrier: { carrierKind: 'nodeLabel', nodeLabel: namedLabelList[0], nodeLabelList, joinEdgeType: annotations.oneOf('graphJoinEdgeType'), nameProperty: annotations.oneOf('graphNameProperty') }, address: addressOrUndefined };
		}
		if (addressOrUndefined && addressOrUndefined.addressRule === 'mintParts') {
			return { carrier: { carrierKind: 'roleOfSubclass' }, address: addressOrUndefined };
		}
		if (addressOrUndefined && addressOrUndefined.addressRule === 'mintStored') {
			return { carrier: { carrierKind: 'storedValue' }, address: addressOrUndefined };
		}
		const memberList = Object.values(ontologyFacts.termFactsByIri).filter((oneFacts) => oneFacts.typeIriList.indexOf(iri) !== -1 && oneFacts.notationList.length === 1);
		if (memberList.length > 0) {
			return { carrier: { carrierKind: 'notationList', memberIriList: memberList.map((oneFacts) => oneFacts.iri) }, address: { addressRule: 'ownIri' } };
		}
		return refusal(`class ${curieOf(iri)} has no carrier this module can read (no graph label, role value, edge type, derivation, address kind, or members with a notation)`);
	};

	const propertyRowOf = (iri) => {
		const annotations = annotationsOf(iri);
		const rangeIri = rangeOf(iri);
		if (annotations.has('graphDerivation')) {
			const derivation = annotations.oneOf('graphDerivation');
			if (derivation === 'edgeTypeNotation') {
				const otherwiseText = annotations.oneOf('graphOtherwise');
				return { carrier: { carrierKind: 'derived', derivation, propertyName: annotations.oneOf('graphProperty'), onEdgeTypeList: annotations.listOf('graphPropertyOnEdgeType'), otherwiseIri: otherwiseText === undefined ? undefined : expandCurie(otherwiseText) }, rangeIri };
			}
			return { carrier: { carrierKind: 'derived', derivation, onEdgeTypeList: annotations.listOf('graphOnEdgeType') }, rangeIri };
		}
		if (annotations.has('graphEdgeEnd')) {
			return { carrier: { carrierKind: 'edgeEnd', edgeEnd: annotations.oneOf('graphEdgeEnd') }, rangeIri };
		}
		if (annotations.has('graphEdgeType')) {
			if (!annotations.has('graphSubjectEnd')) {
				return refusal(`${curieOf(iri)} is carried by an edge and states no edc:graphSubjectEnd`);
			}
			return { carrier: { carrierKind: 'edge', edgeTypeList: annotations.listOf('graphEdgeType'), subjectEnd: annotations.oneOf('graphSubjectEnd') }, rangeIri };
		}
		if (annotations.has('graphProperty') && annotations.has('graphPropertyOn')) {
			const storedAs = annotations.oneOf('graphStoredAs') || (annotations.has('graphStandardFrom') ? 'elementStableId' : undefined);
			if (storedAs === undefined) {
				return refusal(`${curieOf(iri)} states where it is stored and neither edc:graphStoredAs nor edc:graphStandardFrom`);
			}
			const carrierKind = annotations.oneOf('graphPropertyOn') === 'node' ? 'nodeProperty' : 'edgeProperty';
			const liftedToText = annotations.oneOf('graphLiftedTo');
			return { carrier: { carrierKind, propertyName: annotations.oneOf('graphProperty'), storedAs, liftedToIri: liftedToText, standardFromPropertyName: annotations.oneOf('graphStandardFrom'), otherwiseEnd: annotations.oneOf('graphOtherwise') }, rangeIri };
		}
		if (annotations.has('graphProperty')) {
			return refusal(`${curieOf(iri)} states edc:graphProperty ${JSON.stringify(annotations.oneOf('graphProperty'))} and not edc:graphPropertyOn: whether it sits on a node or an edge is not said`);
		}
		return refusal(`property ${curieOf(iri)} has no carrier this module can read`);
	};

	const individualRowOf = (iri) => {
		const facts = factsOf(iri);
		if (facts.notationList.length !== 1) {
			return refusal(`individual ${curieOf(iri)} has ${facts.notationList.length} skos:notation values; the view finds a member by exactly one`);
		}
		return { carrier: { carrierKind: 'notationMember', notation: facts.notationList[0], classIriList: facts.typeIriList }, address: { addressRule: 'ownIri' } };
	};

	const rowList = [];
	for (const iri of ruleTermIriList) {
		const termKind = ontologyFacts.termKindOf(iri);
		const built = termKind === 'class' ? classRowOf(iri) : termKind === 'property' ? propertyRowOf(iri) : individualRowOf(iri);
		if (built.refusalText) {
			return built;
		}
		const use = ontologyFacts.termUseList.find((oneUse) => oneUse.iri === iri);
		const supplementFactNameList = (supplied.factByRowIri[iri] || []);
		const facts = factsOf(iri);
		rowList.push({ iri, curie: curieOf(iri), termKind, ...built, domainIri: facts.domainIriList[0], firstLineNumber: facts.firstLineNumber, usedByShapeIriList: use ? use.usedByShapeIriList : [], neededAsRange: use === undefined, supplementFactNameList });
	}

	const rowByIri = new Map(rowList.map((oneRow) => [oneRow.iri, oneRow]));
	const rowOf = (curieOrIri) => rowByIri.get(expandCurie(curieOrIri));
	const roleCarriedRowList = rowList.filter((oneRow) => oneRow.carrier.carrierKind === 'nodeRoleValue');
	if (roleCarriedRowList.length > 0 && supplied.rolePropertyName === undefined) {
		return refusal(`${roleCarriedRowList.length} classes are carried by a role value, and neither the Turtle nor a supplement names the node property that holds it`);
	}
	const elementRoleClassRowList = roleCarriedRowList.filter((oneRow) => oneRow.address && oneRow.address.addressRule === 'mintParts');
	const notationMemberRowList = Object.values(ontologyFacts.termFactsByIri).filter((oneFacts) => oneFacts.notationList.length === 1).map((oneFacts) => ({ iri: oneFacts.iri, notation: oneFacts.notationList[0], classIriList: oneFacts.typeIriList }));
	const globalFactList = supplied.factList.filter((oneFact) => oneFact.rowCurieList.length === 0).map((oneFact) => ({ factName: oneFact.factName, onTermCurie: oneFact.onTermCurie, usedByRowCurieList: oneFact.usedByRoleCarriedRows ? roleCarriedRowList.map((oneRow) => oneRow.curie) : [] }));
	return {
		versionIri: ontologyFacts.versionIri,
		rowList,
		rowOf,
		iriOf: expandCurie,
		curieOf,
		// a term outside the rows (the identity sample's order, ruled in exportPlan.json) is read by the same annotation reader
		graphPropertyOfTerm: (curieOrIri) => annotationsOf(expandCurie(curieOrIri)).oneOf('graphProperty'),
		subClassIriListOf: (classIri) => subclassIriListOf(classIri),
		isSubclassOf: (classIri, ancestorIri) => {
			const seenSet = new Set();
			const todoList = [classIri];
			while (todoList.length > 0) {
				const oneIri = todoList.pop();
				if (oneIri === ancestorIri) {
					return true;
				}
				if (!seenSet.has(oneIri)) {
					seenSet.add(oneIri);
					factsOf(oneIri).subClassOfIriList.forEach((superIri) => todoList.push(superIri));
				}
			}
			return false;
		},
		elementRoleClassRowList,
		notationMemberRowList,
		placeholderByName,
		viewAddressEncoding,
		rolePropertyName: supplied.rolePropertyName,
		activeShapeIriList: ontologyFacts.activeShapeIriList,
		termUseList: ontologyFacts.termUseList,
		summary: {
			rowCount: rowList.length,
			usedByActiveShapeRowCount: rowList.filter((oneRow) => !oneRow.neededAsRange).length,
			neededAsRangeRowCuries: rowList.filter((oneRow) => oneRow.neededAsRange).map((oneRow) => oneRow.curie),
			readWhollyFromTurtleCount: rowList.filter((oneRow) => oneRow.supplementFactNameList.length === 0).length,
			supplementedRowList: rowList.filter((oneRow) => oneRow.supplementFactNameList.length > 0).map((oneRow) => ({ curie: oneRow.curie, factNameList: oneRow.supplementFactNameList })),
			supplementFactCount: supplied.factList.length,
			globalSupplementFactList: globalFactList,
		},
	};
};

module.exports = { viewRuleOf };
