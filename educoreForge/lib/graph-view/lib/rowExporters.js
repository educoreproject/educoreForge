'use strict';

// rowExporters.js — one graph row becomes its N-Triples lines in the view, for the slice one or more shapes use (graph-view,
// Phase 5). The spike's four exporters (meaningExporter, claimExporter, elementExporter, graphClueExporter) made to read every
// name and rule from the view rule. PURE and synchronous. A row the rule cannot turn into lines is REFUSED as a whole (it
// writes no line); each refusal is { refusalText, elementStableId, standardName } so the caller can name the case it is.
//
//   makeRowExporters({ viewRule, graphNames, viewAddress, standardVersionBySourceKey, hubRowList, termIriSet })
//     → { error } | { hubLinesOf(), meaningLinesOf(meaningRow), claimLinesOf(claimRow), elementLinesOf(elementRow),
//                     graphClueLinesOf(graphClueRow) }   each → { lineList, refusalList } (claimLinesOf adds judgmentIri)
//
// Row shapes (graphFamilies.js makes them from the answers):
//   meaningRow   { stableId, nodePropertyValueByName, sampleOrderText, inHubList: [hubPartValueByName],
//                  outEdgeList: [{ edgeType, targetNode: { stableId, source, role } }] }
//   claimRow     { assertionId, edgeType, startNode, endNode: { ...node, isMeaning }, edgePropertyByName, judgedSubjectNode | null }
//   elementRow   { stableId, source, role, literalValueByPropertyName }
//   graphClueRow { partValueByName, literalValueByPropertyName }
//   hubRowList   [hubPartValueByName]

// sibling modules are required by RELATIVE path, so a test double reaches them (lib/forge-framework/test/testSupport/moduleDouble.js)
const ntriples = require('./ntriples');

const RDF_TYPE_IRI = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

const makeRowExporters = ({ viewRule, graphNames, viewAddress, standardVersionBySourceKey, hubRowList, termIriSet } = {}) => {
	if (!viewRule || !graphNames || !viewAddress || !standardVersionBySourceKey || !Array.isArray(hubRowList) || !(termIriSet instanceof Set)) {
		return { error: 'graph-view REFUSED: the row exporters need viewRule, graphNames, viewAddress, standardVersionBySourceKey, hubRowList and termIriSet' };
	}
	const inSlice = (iri) => termIriSet.has(iri);
	const curieOf = viewRule.curieOf;
	const roleClassRowByRoleValue = {};
	viewRule.elementRoleClassRowList.forEach((oneRow) => {
		roleClassRowByRoleValue[oneRow.carrier.roleValue] = oneRow;
	});
	const elementClassIri = graphNames.element.classIri;
	const meaningClassIri = graphNames.meaning.classIri;
	const judgmentRow = viewRule.rowList.find((oneRow) => oneRow.termKind === 'class' && oneRow.carrier.carrierKind === 'derived');
	const reportsJudgmentRow = viewRule.rowList.find((oneRow) => oneRow.carrier.derivation === 'judgment');
	const relationRow = viewRule.rowList.find((oneRow) => oneRow.carrier.derivation === 'edgeTypeNotation');
	const edgeEndRowList = viewRule.rowList.filter((oneRow) => oneRow.carrier.carrierKind === 'edgeEnd');
	const meaningEdgeRowList = viewRule.rowList.filter((oneRow) => oneRow.termKind === 'property' && oneRow.carrier.carrierKind === 'edge' && oneRow.iri !== graphNames.inHub.row.iri);
	const edgePropertyRowList = viewRule.rowList.filter((oneRow) => oneRow.carrier.carrierKind === 'edgeProperty');
	const borneByJudgment = (oneRow) => oneRow.carrier.liftedToIri === judgmentRow.iri || oneRow.domainIri === judgmentRow.iri;
	const assertionPropertyRowList = edgePropertyRowList.filter((oneRow) => !borneByJudgment(oneRow));
	const judgmentPropertyRowList = edgePropertyRowList.filter(borneByJudgment);
	const judgeRow = judgmentPropertyRowList.find((oneRow) => oneRow.carrier.storedAs === 'address');
	const judgedSubjectRow = graphNames.judgedSubject.row;
	if (!judgmentRow || !reportsJudgmentRow || !relationRow || !judgeRow || edgeEndRowList.length !== 2) {
		return { error: 'graph-view REFUSED: the view rule lacks the judgment, its report, the relation, the judge, or the two claim ends' };
	}
	const subjectEndRow = edgeEndRowList.find((oneRow) => oneRow.carrier.edgeEnd === 'start');
	const objectEndRow = edgeEndRowList.find((oneRow) => oneRow.carrier.edgeEnd === 'end');

	const refusalOf = (refusalText, nodeRow) => ({ refusalText, elementStableId: nodeRow ? nodeRow.stableId : undefined, standardName: nodeRow ? nodeRow.source : undefined });
	const memberIriFor = (classIri, storedText) => {
		const matchList = viewRule.notationMemberRowList.filter((oneMember) => oneMember.notation === storedText && oneMember.classIriList.indexOf(classIri) !== -1);
		return matchList.length === 1 ? { iri: matchList[0].iri } : { error: `graph-view REFUSED: the stored string ${JSON.stringify(storedText)} is the skos:notation of ${matchList.length} members of ${curieOf(classIri)} (must be exactly 1)` };
	};
	// the class a value stored as a sourceKey names: among the range and its subclasses, the one whose name property is that
	const sourceKeyClassIriOf = (propertyRow) => [propertyRow.rangeIri].concat(viewRule.subClassIriListOf(propertyRow.rangeIri)).find((classIri) => viewRule.rowOf(classIri) && viewRule.rowOf(classIri).carrier.nameProperty === propertyRow.carrier.storedAs);
	const standardVersionAddressOf = (classIri, sourceKey) => {
		const version = standardVersionBySourceKey[sourceKey];
		if (version === undefined) {
			return { error: `graph-view REFUSED: ${JSON.stringify(sourceKey)} is the ${graphNames.standardVersion.nameProperty} of no ${graphNames.standardVersion.nodeLabel}` };
		}
		return viewAddress.addressOfClass({ classIri, partValueByName: { [graphNames.standardVersion.nameProperty]: sourceKey, [graphNames.standardVersion.versionPropertyName]: version } });
	};
	const elementAddressCache = new Map();
	const elementAddressOf = (nodeRow) => {
		const cacheName = `${nodeRow.source}\n${nodeRow.stableId}`;
		if (!elementAddressCache.has(cacheName)) {
			const standardVersion = standardVersionBySourceKey[nodeRow.source];
			elementAddressCache.set(cacheName, standardVersion === undefined
				? { error: `graph-view REFUSED: element ${nodeRow.stableId} names ${graphNames.element.standardNamePropertyName} ${JSON.stringify(nodeRow.source)}, which no ${graphNames.standardVersion.nodeLabel}.${graphNames.standardVersion.nameProperty} carries` }
				: viewAddress.elementAddressOf({ classIri: elementClassIri, partValueByName: { standardName: nodeRow.source, standardVersion, elementStableId: nodeRow.stableId } }));
		}
		return elementAddressCache.get(cacheName);
	};
	const valueOfStored = ({ propertyRow, storedText }) => {
		const storedAs = propertyRow.carrier.storedAs;
		if (storedAs === 'literal') {
			return { termText: ntriples.plainLiteralTermOf(storedText).termText };
		}
		if (storedAs === 'notation') {
			const member = memberIriFor(propertyRow.rangeIri, storedText);
			return member.error ? member : { termText: `<${member.iri}>` };
		}
		if (storedAs === 'address') {
			const made = viewAddress.addressOfClass({ classIri: propertyRow.rangeIri, partValueByName: { storedText } });
			return made.error ? made : { termText: `<${made.iri}>`, iri: made.iri };
		}
		if (storedAs === 'sourceKey') {
			const classIri = sourceKeyClassIriOf(propertyRow);
			if (classIri === undefined) {
				return { error: `graph-view REFUSED: ${curieOf(propertyRow.iri)} is stored as ${storedAs}, and no class of its range is named by that property` };
			}
			const made = standardVersionAddressOf(classIri, storedText);
			return made.error ? made : { termText: `<${made.iri}>` };
		}
		return { error: `graph-view REFUSED: ${curieOf(propertyRow.iri)} is stored as ${JSON.stringify(storedAs)}, which this exporter does not write` };
	};

	const hubLinesOf = () => {
		const lineList = [];
		const refusalList = [];
		hubRowList.forEach((hubPartValueByName) => {
			const hub = viewAddress.addressOfClass({ classIri: graphNames.hub.classIri, partValueByName: hubPartValueByName });
			if (hub.error) {
				refusalList.push(refusalOf(hub.error));
				return;
			}
			const made = ntriples.tripleLineOf(hub.iri, RDF_TYPE_IRI, `<${graphNames.hub.classIri}>`);
			return made.error ? refusalList.push(refusalOf(made.error)) : lineList.push(made.lineText);
		});
		return { lineList, refusalList };
	};

	const meaningLinesOf = (meaningRow) => {
		const lineList = [];
		const refusalList = [];
		const add = (subjectIri, predicateIri, objectTermText) => {
			const made = ntriples.tripleLineOf(subjectIri, predicateIri, objectTermText);
			return made.error ? refusalList.push(refusalOf(made.error)) : lineList.push(made.lineText);
		};
		const meaning = viewAddress.addressOfClass({ classIri: meaningClassIri, partValueByName: { storedText: meaningRow.stableId } });
		if (meaning.error) {
			return { lineList: [], refusalList: [refusalOf(meaning.error)] };
		}
		add(meaning.iri, RDF_TYPE_IRI, `<${meaningClassIri}>`);
		if (inSlice(graphNames.inHub.row.iri)) {
			meaningRow.inHubList.forEach((hubPartValueByName) => {
				const hub = viewAddress.addressOfClass({ classIri: graphNames.hub.classIri, partValueByName: hubPartValueByName });
				return hub.error ? refusalList.push(refusalOf(hub.error)) : add(meaning.iri, graphNames.inHub.row.iri, `<${hub.iri}>`);
			});
		}
		graphNames.meaning.nodePropertyRowList.filter((oneRow) => inSlice(oneRow.iri)).forEach((propertyRow) => {
			const storedText = meaningRow.nodePropertyValueByName[propertyRow.carrier.propertyName];
			if (typeof storedText !== 'string') {
				return;
			}
			const made = valueOfStored({ propertyRow, storedText });
			return made.error ? refusalList.push(refusalOf(`${meaningRow.stableId}: ${made.error}`)) : add(meaning.iri, propertyRow.iri, made.termText);
		});
		// the edge types this meaning's hub(s) may carry: a placeholder stands for the hub's value its rule names
		const edgeRowByEdgeType = {};
		meaningRow.inHubList.forEach((hubPartValueByName) => meaningEdgeRowList.forEach((edgeRow) => edgeRow.carrier.edgeTypeList.forEach((edgeTypeTemplate) => {
			const edgeType = Object.keys(graphNames.placeholderByName).reduce((soFar, placeholderText) => soFar.split(placeholderText).join(hubPartValueByName[graphNames.placeholderByName[placeholderText].propertyName]), edgeTypeTemplate);
			edgeRowByEdgeType[edgeType] = edgeRow;
		})));
		meaningRow.outEdgeList.forEach((oneEdge) => {
			const edgeRow = edgeRowByEdgeType[oneEdge.edgeType];
			if (edgeRow === undefined) {
				refusalList.push(refusalOf(`graph-view REFUSED: ${meaningRow.stableId} has an outgoing ${oneEdge.edgeType} edge, which the view rule does not carry for its hub(s)`));
				return;
			}
			if (!inSlice(edgeRow.iri)) {
				return;
			}
			const target = viewRule.isSubclassOf(edgeRow.rangeIri, meaningClassIri)
				? viewAddress.addressOfClass({ classIri: meaningClassIri, partValueByName: { storedText: oneEdge.targetNode.stableId } })
				: viewRule.isSubclassOf(edgeRow.rangeIri, elementClassIri) ? elementAddressOf(oneEdge.targetNode) : { error: `graph-view REFUSED: ${curieOf(edgeRow.iri)} ends at ${curieOf(edgeRow.rangeIri)}, which has no node address` };
			return target.error ? refusalList.push(refusalOf(target.error, oneEdge.targetNode)) : add(meaning.iri, edgeRow.iri, `<${target.iri}>`);
		});
		return refusalList.length > 0 ? { lineList: [], refusalList } : { lineList, refusalList };
	};

	// a node is typed once, by the first claim that names it; a REFUSED claim writes nothing, so the types it would have
	// written are taken back and the next claim that names the node types it
	const typedNodeSet = new Set();
	let typedThisRowList = [];
	const markTyped = (nodeIri) => {
		typedNodeSet.add(nodeIri);
		typedThisRowList.push(nodeIri);
	};

	const claimLinesOf = (claimRow) => {
		typedThisRowList = [];
		const lineList = [];
		const refusalList = [];
		const add = (subjectIri, predicateIri, objectTermText) => {
			const made = ntriples.tripleLineOf(subjectIri, predicateIri, objectTermText);
			return made.error ? refusalList.push(refusalOf(made.error)) : lineList.push(made.lineText);
		};
		const refusedRow = (oneRefusalList) => ({ lineList: [], refusalList: oneRefusalList, judgmentIri: undefined });
		if (graphNames.assertion.edgeTypeList.indexOf(claimRow.edgeType) === -1) {
			return refusedRow([refusalOf(`graph-view REFUSED: ${claimRow.assertionId}: edge type ${claimRow.edgeType} carries no claim`)]);
		}
		const assertion = viewAddress.addressOfClass({ classIri: graphNames.assertion.classIri, partValueByName: { storedText: claimRow.assertionId } });
		if (assertion.error) {
			return refusedRow([refusalOf(assertion.error)]);
		}
		// whether a claim is in the view does not depend on which shape looks: an element end the address scheme refuses
		// refuses the whole claim under every slice, even one that writes neither end
		const endRefusalList = [claimRow.startNode].concat(claimRow.endNode.isMeaning ? [] : [claimRow.endNode])
			.filter((nodeRow) => standardVersionBySourceKey[nodeRow.source] !== undefined)
			.map((nodeRow) => ({ nodeRow, made: elementAddressOf(nodeRow) }))
			.filter((onePair) => onePair.made.error)
			.map((onePair) => refusalOf(onePair.made.error, onePair.nodeRow));
		if (endRefusalList.length > 0) {
			return refusedRow(endRefusalList);
		}
		const elementOf = (nodeRow) => {
			const element = elementAddressOf(nodeRow);
			if (element.error) {
				refusalList.push(refusalOf(element.error, nodeRow));
				return undefined;
			}
			if (!typedNodeSet.has(element.iri)) {
				const roleClassRow = roleClassRowByRoleValue[nodeRow.role];
				if (roleClassRow === undefined) {
					refusalList.push(refusalOf(`graph-view REFUSED: element ${nodeRow.stableId} has ${graphNames.rolePropertyName} ${JSON.stringify(nodeRow.role)}, which is no element role in the view rule`, nodeRow));
					return undefined;
				}
				markTyped(element.iri);
				add(element.iri, RDF_TYPE_IRI, `<${roleClassRow.iri}>`);
			}
			return element.iri;
		};
		const endIriOf = (nodeRow, isMeaning) => {
			if (!isMeaning) {
				return elementOf(nodeRow);
			}
			const meaning = viewAddress.addressOfClass({ classIri: meaningClassIri, partValueByName: { storedText: nodeRow.stableId } });
			if (meaning.error) {
				refusalList.push(refusalOf(meaning.error));
				return undefined;
			}
			if (!typedNodeSet.has(meaning.iri)) {
				markTyped(meaning.iri);
				add(meaning.iri, RDF_TYPE_IRI, `<${meaningClassIri}>`);
			}
			return meaning.iri;
		};
		const propertyByName = claimRow.edgePropertyByName;
		add(assertion.iri, RDF_TYPE_IRI, `<${graphNames.assertion.classIri}>`);
		if (inSlice(subjectEndRow.iri)) {
			const subjectIri = endIriOf(claimRow.startNode, false);
			if (subjectIri) {
				add(assertion.iri, subjectEndRow.iri, `<${subjectIri}>`);
			}
		}
		if (inSlice(objectEndRow.iri)) {
			const objectIri = endIriOf(claimRow.endNode, claimRow.endNode.isMeaning);
			if (objectIri) {
				add(assertion.iri, objectEndRow.iri, `<${objectIri}>`);
			}
		}
		if (inSlice(relationRow.iri)) {
			let member;
			if (relationRow.carrier.onEdgeTypeList.indexOf(claimRow.edgeType) !== -1) {
				const declared = memberIriFor(relationRow.rangeIri, propertyByName[relationRow.carrier.propertyName]);
				member = declared.error ? { iri: relationRow.carrier.otherwiseIri } : declared;
			} else {
				member = memberIriFor(relationRow.rangeIri, claimRow.edgeType);
			}
			if (member.error || !member.iri) {
				refusalList.push(refusalOf(`graph-view REFUSED: ${claimRow.assertionId}: ${member.error || 'its relation has no otherwise value'}`));
			} else {
				add(assertion.iri, relationRow.iri, `<${member.iri}>`);
			}
		}
		assertionPropertyRowList.filter((propertyRow) => inSlice(propertyRow.iri)).forEach((propertyRow) => {
			const storedText = propertyByName[propertyRow.carrier.propertyName];
			if (typeof storedText !== 'string') {
				return;
			}
			const made = valueOfStored({ propertyRow, storedText });
			return made.error ? refusalList.push(refusalOf(`graph-view REFUSED: ${claimRow.assertionId}: ${curieOf(propertyRow.iri)}: ${made.error}`)) : add(assertion.iri, propertyRow.iri, made.termText);
		});
		let judgmentIri;
		if (reportsJudgmentRow.carrier.onEdgeTypeList.indexOf(claimRow.edgeType) !== -1 && inSlice(reportsJudgmentRow.iri)) {
			const judgeText = propertyByName[judgeRow.carrier.propertyName];
			const judge = valueOfStored({ propertyRow: judgeRow, storedText: judgeText });
			const hasStoredJudgedSubject = typeof propertyByName[judgedSubjectRow.carrier.propertyName] === 'string';
			const judgedNode = hasStoredJudgedSubject ? claimRow.judgedSubjectNode : (judgedSubjectRow.carrier.otherwiseEnd === 'start' ? claimRow.startNode : claimRow.endNode);
			const meaning = claimRow.endNode.isMeaning ? viewAddress.addressOfClass({ classIri: meaningClassIri, partValueByName: { storedText: claimRow.endNode.stableId } }) : { error: 'its object is not a meaning' };
			if (judge.error || !judgedNode || meaning.error) {
				refusalList.push(refusalOf(`graph-view REFUSED: ${claimRow.assertionId}: its judgment cannot be built (judge ${JSON.stringify(judgeText)}${judge.error ? `: ${judge.error}` : ''}; judged subject ${JSON.stringify(propertyByName[judgedSubjectRow.carrier.propertyName])} ${judgedNode ? 'found' : `names no node of ${JSON.stringify(propertyByName[judgedSubjectRow.carrier.standardFromPropertyName])}`}; meaning ${meaning.error ? meaning.error : 'present'})`));
			} else {
				// the judged subject is written (and typed) only where the slice uses it; its address is needed always
				const judgedSubjectIri = inSlice(judgedSubjectRow.iri) ? elementOf(judgedNode) : elementAddressOf(judgedNode).iri;
				const valueIriByPropertyIri = { [judgeRow.iri]: judge.iri, [judgedSubjectRow.iri]: judgedSubjectIri, [objectEndRow.iri]: meaning.iri };
				const inputIriByName = {};
				judgmentRow.address.hashInputList.forEach((oneInput) => {
					inputIriByName[oneInput.inputName] = valueIriByPropertyIri[oneInput.propertyIri];
				});
				const judgment = judgedSubjectIri ? viewAddress.judgmentAddressOf({ classIri: judgmentRow.iri, inputIriByName }) : { error: 'no judged subject address' };
				if (judgment.error) {
					refusalList.push(refusalOf(`graph-view REFUSED: ${claimRow.assertionId}: ${judgment.error}`));
				} else {
					judgmentIri = judgment.iri;
					add(assertion.iri, reportsJudgmentRow.iri, `<${judgment.iri}>`);
					if (!typedNodeSet.has(judgment.iri)) {
						markTyped(judgment.iri);
						add(judgment.iri, RDF_TYPE_IRI, `<${judgmentRow.iri}>`);
						if (inSlice(judgeRow.iri)) {
							add(judgment.iri, judgeRow.iri, `<${judge.iri}>`);
						}
						if (inSlice(judgedSubjectRow.iri)) {
							add(judgment.iri, judgedSubjectRow.iri, `<${judgedSubjectIri}>`);
						}
					}
				}
			}
		}
		if (refusalList.length > 0) {
			typedThisRowList.forEach((nodeIri) => typedNodeSet.delete(nodeIri));
			return refusedRow(refusalList);
		}
		return { lineList, refusalList, judgmentIri };
	};

	const elementOfRow = viewRule.rowList.find((oneRow) => oneRow.carrier.carrierKind === 'nodeProperty' && oneRow.carrier.storedAs === 'sourceKey' && oneRow.domainIri === elementClassIri);
	const elementLinesOf = (elementRow) => {
		const lineList = [];
		const refusalList = [];
		if (standardVersionBySourceKey[elementRow.source] === undefined) {
			return { lineList, refusalList: [refusalOf(`graph-view REFUSED: element ${elementRow.stableId} names ${graphNames.element.standardNamePropertyName} ${JSON.stringify(elementRow.source)}, which no ${graphNames.standardVersion.nodeLabel}.${graphNames.standardVersion.nameProperty} carries`, elementRow)] };
		}
		const roleClassRow = roleClassRowByRoleValue[elementRow.role];
		if (roleClassRow === undefined) {
			return { lineList, refusalList: [refusalOf(`graph-view REFUSED: element ${elementRow.stableId} has ${graphNames.rolePropertyName} ${JSON.stringify(elementRow.role)}, which is no element role in the view rule`, elementRow)] };
		}
		const element = elementAddressOf(elementRow);
		if (element.error) {
			return { lineList, refusalList: [refusalOf(element.error, elementRow)] };
		}
		const add = (predicateIri, objectTermText) => {
			const made = ntriples.tripleLineOf(element.iri, predicateIri, objectTermText);
			return made.error ? refusalList.push(refusalOf(made.error, elementRow)) : lineList.push(made.lineText);
		};
		if (inSlice(roleClassRow.iri)) {
			add(RDF_TYPE_IRI, `<${roleClassRow.iri}>`);
		}
		if (elementOfRow && inSlice(elementOfRow.iri)) {
			const made = elementOfRow.carrier.propertyName === graphNames.element.standardNamePropertyName ? valueOfStored({ propertyRow: elementOfRow, storedText: elementRow.source }) : { error: `graph-view REFUSED: ${curieOf(elementOfRow.iri)} is stored in ${elementOfRow.carrier.propertyName}, which the element page does not read` };
			if (made.error) {
				refusalList.push(refusalOf(made.error, elementRow));
			} else {
				add(elementOfRow.iri, made.termText);
			}
		}
		graphNames.element.literalRowList.filter((oneRow) => inSlice(oneRow.iri)).forEach((propertyRow) => {
			const storedText = elementRow.literalValueByPropertyName[propertyRow.carrier.propertyName];
			if (typeof storedText === 'string') {
				add(propertyRow.iri, ntriples.plainLiteralTermOf(storedText).termText);
			}
		});
		return refusalList.length > 0 ? { lineList: [], refusalList } : { lineList, refusalList };
	};

	const graphClueLinesOf = (graphClueRow) => {
		const clue = viewAddress.addressOfClass({ classIri: graphNames.clue.classIri, partValueByName: graphClueRow.partValueByName });
		if (clue.error) {
			return { lineList: [], refusalList: [refusalOf(clue.error)] };
		}
		const lineList = [];
		const refusalList = [];
		const add = (predicateIri, objectTermText) => {
			const made = ntriples.tripleLineOf(clue.iri, predicateIri, objectTermText);
			return made.error ? refusalList.push(refusalOf(made.error)) : lineList.push(made.lineText);
		};
		if (inSlice(graphNames.clue.classIri)) {
			add(RDF_TYPE_IRI, `<${graphNames.clue.classIri}>`);
		}
		graphNames.clue.nodePropertyRowList.filter((oneRow) => inSlice(oneRow.iri)).forEach((propertyRow) => {
			const storedText = graphClueRow.literalValueByPropertyName[propertyRow.carrier.propertyName];
			if (typeof storedText !== 'string') {
				return;
			}
			const made = valueOfStored({ propertyRow, storedText });
			return made.error ? refusalList.push(refusalOf(made.error)) : add(propertyRow.iri, made.termText);
		});
		return refusalList.length > 0 ? { lineList: [], refusalList } : { lineList, refusalList };
	};

	return { hubLinesOf, meaningLinesOf, claimLinesOf, elementLinesOf, graphClueLinesOf };
};

module.exports = { makeRowExporters };
