'use strict';

// claimExporter.js — one claim edge from the graph becomes its N-Triples lines in the view (ontology forge Phase 1): the hard
// half of the rule. An edge becomes an edc:Assertion at its assertionId; a bridge edge reports a derived edc:Judgment at a
// view-only address (judge + judged subject + meaning, NOT the relation: D10); a stored string becomes an individual (a judge
// identity an agentJudge IRI, declaredBy a StandardVersion view IRI, a hash a decisionSchemaBlock IRI). PURE and synchronous;
// what the rule cannot turn into triples is REFUSED by name into refusalList.
//
//   makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey, termCurieSet })
//     → { error } | { claimLinesOf(claimRow) → { lineList, refusalList, judgmentIri } }   (a refused row: lineList [])
//
//   claimRow: { assertionId, edgeType,
//               startNode: { stableId, source, role }, endNode: { stableId, source, role, isMeaning },
//               edgePropertyByName: { decisionBlockHash, judgeIdentity, judgedSubjectStableId, mappingKind,
//                                     predicateAssertedBy, mappingMethod, sourcePredicate, declaredBy, provenanceTier },
//               judgedSubjectNode: { stableId, source, role } | null }      (the node judgedSubjectStableId names, if any)

const path = require('path');
const viewRulesLib = require(path.join(__dirname, 'viewRules'));
const viewIri = require(path.join(__dirname, 'viewIri'));
const ntriples = require(path.join(__dirname, 'ntriples'));

const RDF_TYPE_IRI = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

const makeClaimExporter = ({ viewRules, turtleFacts, standardVersionBySourceKey, termCurieSet } = {}) => {
	if (!viewRules || !turtleFacts || !standardVersionBySourceKey || !(termCurieSet instanceof Set)) {
		return { error: 'claimExporter REFUSED: viewRules, turtleFacts, standardVersionBySourceKey and termCurieSet are all required' };
	}
	const rowOf = (termCurie) => viewRulesLib.rowFor(viewRules, termCurie);
	const assertionRow = rowOf('edc:Assertion');
	const relationRow = rowOf('edc:relation');
	const reportsJudgmentRow = rowOf('edc:reportsJudgment');
	const propertyNameOf = (termCurie) => (rowOf(termCurie) ? rowOf(termCurie).carrier.propertyName : undefined);
	if (!assertionRow || !relationRow || !reportsJudgmentRow) {
		return { error: 'claimExporter REFUSED: the view rule lacks edc:Assertion, edc:relation or edc:reportsJudgment' };
	}
	const roleClassIriByRoleValue = viewRulesLib.roleClassIriByRoleValueOf(viewRules);
	const iriOf = viewRulesLib.iriOfCurie;
	const inSlice = (termCurie) => termCurieSet.has(termCurie);
	const bridgeEdgeTypeSet = new Set(reportsJudgmentRow.carrier.onlyForEdgeTypeList);
	const declaredRule = relationRow.carrier.declaredCorrespondence;
	const literalTermList = ['edc:mappingKind', 'edc:predicateAssertedBy', 'edc:justification'];
	// a node is typed once, by the first row that names it; a REFUSED row writes no line at all, so the types it would have
	// written are taken back (typedThisRowList) and the next row that names the node types it
	const typedNodeSet = new Set();
	let typedThisRowList = [];
	const markTyped = (nodeIri) => {
		typedNodeSet.add(nodeIri);
		typedThisRowList.push(nodeIri);
	};

	const relationIriOf = (claimRow) => {
		if (claimRow.edgeType === declaredRule.edgeType) {
			const sourcePredicate = claimRow.edgePropertyByName[declaredRule.sourcePredicatePropertyName];
			const member = viewRulesLib.memberIriForNotation({ turtleFacts, memberClass: 'edc:Relation', storedText: sourcePredicate });
			return member.error ? { iri: iriOf(declaredRule.otherwise) } : { iri: member.memberIri };
		}
		if (relationRow.carrier.edgeTypeIsNotationFor.indexOf(claimRow.edgeType) === -1) {
			return { error: `claimExporter REFUSED: ${claimRow.assertionId}: edge type ${claimRow.edgeType} has no relation rule` };
		}
		const member = viewRulesLib.memberIriForNotation({ turtleFacts, memberClass: 'edc:Relation', storedText: claimRow.edgeType });
		return member.error ? { error: member.error } : { iri: member.memberIri };
	};

	// an element's IRI, and once per element its rdf:type from its role (sh:class edc:Element needs it)
	const elementOf = (nodeRow, lineList, refusalList, lineOrRefusal) => {
		const standardVersion = standardVersionBySourceKey[nodeRow.source];
		if (standardVersion === undefined) {
			refusalList.push(`claimExporter REFUSED: element ${nodeRow.stableId} names _source ${JSON.stringify(nodeRow.source)}, which no StandardDefinition.sourceKey carries`);
			return undefined;
		}
		const element = viewIri.elementIriFor({ sourceKey: nodeRow.source, standardVersion, stableId: nodeRow.stableId });
		if (element.error) {
			refusalList.push(element.error);
			return undefined;
		}
		if (!typedNodeSet.has(element.iri)) {
			const roleClassIri = roleClassIriByRoleValue[nodeRow.role];
			if (roleClassIri === undefined) {
				refusalList.push(`claimExporter REFUSED: element ${nodeRow.stableId} has role ${JSON.stringify(nodeRow.role)}, which is no element role in the view rule`);
				return undefined;
			}
			markTyped(element.iri);
			lineOrRefusal(element.iri, RDF_TYPE_IRI, `<${roleClassIri}>`);
		}
		return element.iri;
	};

	const claimLinesOf = (claimRow) => {
		typedThisRowList = [];
		const lineList = [];
		const refusalList = [];
		const lineOrRefusal = (subjectIri, predicateIri, objectTermText) => {
			const made = ntriples.tripleLineOf(subjectIri, predicateIri, objectTermText);
			if (made.error) {
				refusalList.push(made.error);
				return;
			}
			lineList.push(made.lineText);
		};
		if (assertionRow.carrier.edgeTypeList.indexOf(claimRow.edgeType) === -1) {
			return { lineList, refusalList: [`claimExporter REFUSED: ${claimRow.assertionId}: edge type ${claimRow.edgeType} is not an edc:Assertion edge type`], judgmentIri: undefined };
		}
		const assertion = viewIri.assertionIriFor(claimRow.assertionId);
		if (assertion.error) {
			return { lineList, refusalList: [assertion.error], judgmentIri: undefined };
		}
		// whether a claim is in the view does not depend on which shape looks: an end the address scheme cannot address
		// refuses the whole row under EVERY slice, even one that writes neither end
		const endAddressRefusalList = [claimRow.startNode].concat(claimRow.endNode.isMeaning ? [] : [claimRow.endNode])
			.filter((nodeRow) => standardVersionBySourceKey[nodeRow.source] !== undefined)
			.map((nodeRow) => viewIri.elementIriFor({ sourceKey: nodeRow.source, standardVersion: standardVersionBySourceKey[nodeRow.source], stableId: nodeRow.stableId }).error)
			.filter(Boolean);
		if (endAddressRefusalList.length > 0) {
			return { lineList: [], refusalList: endAddressRefusalList, judgmentIri: undefined };
		}
		const propertyByName = claimRow.edgePropertyByName;
		lineOrRefusal(assertion.iri, RDF_TYPE_IRI, `<${iriOf('edc:Assertion')}>`);
		if (inSlice('edc:subject')) {
			const subjectIri = elementOf(claimRow.startNode, lineList, refusalList, lineOrRefusal);
			if (subjectIri) {
				lineOrRefusal(assertion.iri, iriOf('edc:subject'), `<${subjectIri}>`);
			}
		}
		let meaningIri;
		if (inSlice('edc:object')) {
			if (claimRow.endNode.isMeaning) {
				const meaning = viewIri.meaningIriFor(claimRow.endNode.stableId);
				if (meaning.error) {
					refusalList.push(meaning.error);
				} else {
					meaningIri = meaning.iri;
					if (!typedNodeSet.has(meaning.iri)) {
						markTyped(meaning.iri);
						lineOrRefusal(meaning.iri, RDF_TYPE_IRI, `<${iriOf('edc:Meaning')}>`);
					}
					lineOrRefusal(assertion.iri, iriOf('edc:object'), `<${meaning.iri}>`);
				}
			} else {
				const objectIri = elementOf(claimRow.endNode, lineList, refusalList, lineOrRefusal);
				if (objectIri) {
					lineOrRefusal(assertion.iri, iriOf('edc:object'), `<${objectIri}>`);
				}
			}
		}
		if (inSlice('edc:relation')) {
			const relation = relationIriOf(claimRow);
			if (relation.error) {
				refusalList.push(relation.error);
			} else {
				lineOrRefusal(assertion.iri, iriOf('edc:relation'), `<${relation.iri}>`);
			}
		}
		if (inSlice('edc:inDecisionBlock') && typeof propertyByName[propertyNameOf('edc:inDecisionBlock')] === 'string') {
			const block = viewIri.decisionBlockIriFor(propertyByName[propertyNameOf('edc:inDecisionBlock')]);
			if (block.error) {
				refusalList.push(block.error);
			} else {
				lineOrRefusal(assertion.iri, iriOf('edc:inDecisionBlock'), `<${block.iri}>`);
			}
		}
		if (inSlice('edc:declaredIn') && typeof propertyByName[propertyNameOf('edc:declaredIn')] === 'string') {
			const declaringSourceKey = propertyByName[propertyNameOf('edc:declaredIn')];
			const standardVersion = viewIri.standardVersionViewIriFor({ sourceKey: declaringSourceKey, version: standardVersionBySourceKey[declaringSourceKey] });
			if (standardVersion.error) {
				refusalList.push(`claimExporter REFUSED: ${claimRow.assertionId}: declaredBy ${JSON.stringify(declaringSourceKey)}: ${standardVersion.error}`);
			} else {
				lineOrRefusal(assertion.iri, iriOf('edc:declaredIn'), `<${standardVersion.iri}>`);
			}
		}
		literalTermList.filter(inSlice).forEach((termCurie) => {
			const storedText = propertyByName[propertyNameOf(termCurie)];
			if (typeof storedText === 'string') {
				lineOrRefusal(assertion.iri, iriOf(termCurie), ntriples.plainLiteralTermOf(storedText).termText);
			}
		});
		const storedTierText = propertyByName[propertyNameOf('edc:provenanceTier')];
		if (inSlice('edc:provenanceTier') && typeof storedTierText === 'string') {
			const tier = viewRulesLib.memberIriForNotation({ turtleFacts, memberClass: rowOf('edc:provenanceTier').carrier.memberClass, storedText: storedTierText });
			if (tier.error) {
				refusalList.push(`claimExporter REFUSED: ${claimRow.assertionId}: provenanceTier: ${tier.error}`);
			} else {
				lineOrRefusal(assertion.iri, iriOf('edc:provenanceTier'), `<${tier.memberIri}>`);
			}
		}
		let judgmentIri;
		if (bridgeEdgeTypeSet.has(claimRow.edgeType) && inSlice('edc:reportsJudgment')) {
			const judgeIdentity = propertyByName[propertyNameOf('edc:assertedBy')];
			const judge = viewIri.judgeIriFor(judgeIdentity);
			const judgedNode = typeof propertyByName.judgedSubjectStableId === 'string' ? claimRow.judgedSubjectNode : claimRow.startNode;
			// the judgment's address needs the meaning whether or not this slice writes edc:object
			if (meaningIri === undefined && claimRow.endNode.isMeaning && !viewIri.meaningIriFor(claimRow.endNode.stableId).error) {
				meaningIri = viewIri.meaningIriFor(claimRow.endNode.stableId).iri;
			}
			if (judge.error || !judgedNode || judgedNode.source !== claimRow.startNode.source || meaningIri === undefined) {
				refusalList.push(`claimExporter REFUSED: ${claimRow.assertionId}: its judgment cannot be built (judge ${JSON.stringify(judgeIdentity)}${judge.error ? `: ${judge.error}` : ''}; judged subject ${JSON.stringify(propertyByName.judgedSubjectStableId)} ${judgedNode ? `in ${judgedNode.source}, edge subject in ${claimRow.startNode.source}` : 'names no node'}; meaning ${meaningIri ? 'present' : 'absent'})`);
			} else {
				// the judged subject is written (and typed) only where the slice uses edc:judgedSubject; its address is needed always
				const judgedSubjectIri = inSlice('edc:judgedSubject') ? elementOf(judgedNode, lineList, refusalList, lineOrRefusal) : (viewIri.elementIriFor({ sourceKey: judgedNode.source, standardVersion: standardVersionBySourceKey[judgedNode.source], stableId: judgedNode.stableId }).iri);
				const judgment = judgedSubjectIri ? viewIri.judgmentViewIriFor({ judgeIri: judge.iri, judgedSubjectIri, meaningIri }) : { error: 'no judged subject IRI' };
				if (judgment.error) {
					refusalList.push(`claimExporter REFUSED: ${claimRow.assertionId}: ${judgment.error}`);
				} else {
					judgmentIri = judgment.iri;
					lineOrRefusal(assertion.iri, iriOf('edc:reportsJudgment'), `<${judgment.iri}>`);
					if (!typedNodeSet.has(judgment.iri)) {
						markTyped(judgment.iri);
						lineOrRefusal(judgment.iri, RDF_TYPE_IRI, `<${iriOf('edc:Judgment')}>`);
						if (inSlice('edc:assertedBy')) {
							lineOrRefusal(judgment.iri, iriOf('edc:assertedBy'), `<${judge.iri}>`);
						}
						if (inSlice('edc:judgedSubject')) {
							lineOrRefusal(judgment.iri, iriOf('edc:judgedSubject'), `<${judgedSubjectIri}>`);
						}
					}
				}
			}
		}
		if (refusalList.length > 0) {
			typedThisRowList.forEach((nodeIri) => typedNodeSet.delete(nodeIri));
			return { lineList: [], refusalList, judgmentIri: undefined };
		}
		return { lineList, refusalList, judgmentIri };
	};

	return { claimLinesOf };
};

module.exports = { makeClaimExporter };
