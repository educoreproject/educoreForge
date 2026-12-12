'use strict';

// meaningExporter.js — one meaning row from the graph becomes its N-Triples lines in the view, by the rule in
// graphViewRules.json (ontology forge Phase 1). PURE and synchronous; a row the rule cannot turn into triples is REFUSED
// by name into refusalList, never skipped silently and never repaired.
//
//   makeMeaningExporter({ viewRules, turtleFacts, standardVersionBySourceKey, termCurieSet })
//     → { error } | { hubLinesOf(hubRowList), meaningLinesOf(meaningRow) }
//
//   hubRowList:  [{ hubName, version }]                                 (HubDefinition nodes)
//   meaningRow:  { stableId, referenceTier, propertyName,
//                  inHubList: [{ hubName, version }],                   (IN_HUB edges; their count is what MeaningShape checks)
//                  outEdgeList: [{ edgeType, targetStableId, targetSource, targetRole }] }   (every other edge out of the node)
//   → { lineList, refusalList }
//
// termCurieSet is the SLICE: only the terms the shape being run uses (turtleFacts' usedByShapeList) are written, so each
// shape is validated on the slice it targets. An outgoing edge whose term is outside the slice is left out on purpose; an
// edge type the rule does not know at all is refused.

const path = require('path');
const viewRulesLib = require(path.join(__dirname, 'viewRules'));
const viewIri = require(path.join(__dirname, 'viewIri'));
const ntriples = require(path.join(__dirname, 'ntriples'));

const RDF_TYPE_IRI = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

const makeMeaningExporter = ({ viewRules, turtleFacts, standardVersionBySourceKey, termCurieSet } = {}) => {
	if (!viewRules || !turtleFacts || !standardVersionBySourceKey || !(termCurieSet instanceof Set)) {
		return { error: 'meaningExporter REFUSED: viewRules, turtleFacts, standardVersionBySourceKey and termCurieSet are all required' };
	}
	const requiredRow = (termCurie) => viewRulesLib.rowFor(viewRules, termCurie);
	const meaningRow = requiredRow('edc:Meaning');
	const inHubRow = requiredRow('edc:inHub');
	const meaningKindRow = requiredRow('edc:meaningKind');
	const hasTermMeaningRow = requiredRow('edc:hasTermMeaning');
	const propertyNameRow = requiredRow('edc:propertyName');
	const slotRowList = viewRules.ruleList.filter((oneRow) => oneRow.carrier.edgeTypeTemplate !== undefined);
	if (!meaningRow || !inHubRow || !meaningKindRow || !hasTermMeaningRow || !propertyNameRow || slotRowList.length === 0) {
		return { error: 'meaningExporter REFUSED: the view rule lacks a row for edc:Meaning, edc:inHub, edc:meaningKind, edc:hasTermMeaning, edc:propertyName or the slots' };
	}
	const inSlice = (termCurie) => termCurieSet.has(termCurie);
	const iriOf = viewRulesLib.iriOfCurie;
	const elementIriCache = new Map();

	const elementIriOf = ({ targetStableId, targetSource }) => {
		const cacheName = `${targetSource}\n${targetStableId}`;
		if (!elementIriCache.has(cacheName)) {
			const standardVersion = standardVersionBySourceKey[targetSource];
			elementIriCache.set(cacheName, standardVersion === undefined ? { error: `meaningExporter REFUSED: element ${targetStableId} names _source ${JSON.stringify(targetSource)}, which no StandardDefinition.sourceKey carries` } : viewIri.elementIriFor({ sourceKey: targetSource, standardVersion, stableId: targetStableId }));
		}
		return elementIriCache.get(cacheName);
	};

	const lineOrRefusal = (lineList, refusalList, subjectIri, predicateIri, objectTermText) => {
		const made = ntriples.tripleLineOf(subjectIri, predicateIri, objectTermText);
		if (made.error) {
			refusalList.push(made.error);
			return;
		}
		lineList.push(made.lineText);
	};

	const hubLinesOf = (hubRowList) => {
		const lineList = [];
		const refusalList = [];
		if (!inSlice('edc:Hub') && !inSlice('edc:inHub')) {
			return { lineList, refusalList };
		}
		hubRowList.forEach((oneHub) => {
			const hub = viewIri.hubViewIriFor({ hubName: oneHub.hubName, version: oneHub.version });
			if (hub.error) {
				refusalList.push(hub.error);
				return;
			}
			lineOrRefusal(lineList, refusalList, hub.iri, RDF_TYPE_IRI, `<${iriOf('edc:Hub')}>`);
		});
		return { lineList, refusalList };
	};

	const meaningLinesOf = (oneMeaning) => {
		const lineList = [];
		const refusalList = [];
		const meaning = viewIri.meaningIriFor(oneMeaning.stableId);
		if (meaning.error) {
			return { lineList, refusalList: [meaning.error] };
		}
		lineOrRefusal(lineList, refusalList, meaning.iri, RDF_TYPE_IRI, `<${iriOf('edc:Meaning')}>`);
		if (inSlice('edc:inHub')) {
			oneMeaning.inHubList.forEach((oneHub) => {
				const hub = viewIri.hubViewIriFor({ hubName: oneHub.hubName, version: oneHub.version });
				if (hub.error) {
					refusalList.push(hub.error);
					return;
				}
				lineOrRefusal(lineList, refusalList, meaning.iri, iriOf('edc:inHub'), `<${hub.iri}>`);
			});
		}
		if (inSlice('edc:meaningKind') && oneMeaning.referenceTier !== null && oneMeaning.referenceTier !== undefined) {
			const member = viewRulesLib.memberIriForNotation({ turtleFacts, memberClass: meaningKindRow.carrier.memberClass, storedText: oneMeaning.referenceTier });
			if (member.error) {
				refusalList.push(`${oneMeaning.stableId}: ${member.error}`);
			} else {
				lineOrRefusal(lineList, refusalList, meaning.iri, iriOf('edc:meaningKind'), `<${member.memberIri}>`);
			}
		}
		if (inSlice('edc:propertyName') && typeof oneMeaning.propertyName === 'string') {
			lineOrRefusal(lineList, refusalList, meaning.iri, iriOf('edc:propertyName'), ntriples.plainLiteralTermOf(oneMeaning.propertyName).termText);
		}
		// the slot edge types this meaning's hub(s) may carry: {HUB} is the hub's own name
		const slotTermByEdgeType = {};
		oneMeaning.inHubList.forEach((oneHub) => slotRowList.forEach((oneSlotRow) => {
			slotTermByEdgeType[oneSlotRow.carrier.edgeTypeTemplate.replace('{HUB}', oneHub.hubName)] = oneSlotRow.term;
		}));
		oneMeaning.outEdgeList.forEach((oneEdge) => {
			if (oneEdge.edgeType === hasTermMeaningRow.carrier.edgeType) {
				if (!inSlice('edc:hasTermMeaning')) {
					return;
				}
				const termMeaning = viewIri.meaningIriFor(oneEdge.targetStableId);
				if (termMeaning.error) {
					refusalList.push(termMeaning.error);
					return;
				}
				lineOrRefusal(lineList, refusalList, meaning.iri, iriOf('edc:hasTermMeaning'), `<${termMeaning.iri}>`);
				return;
			}
			const slotTerm = slotTermByEdgeType[oneEdge.edgeType];
			if (slotTerm === undefined) {
				refusalList.push(`meaningExporter REFUSED: ${oneMeaning.stableId} has an outgoing ${oneEdge.edgeType} edge, which the view rule does not carry for its hub(s) ${JSON.stringify(oneMeaning.inHubList.map((oneHub) => oneHub.hubName))}`);
				return;
			}
			if (!inSlice(slotTerm)) {
				return;
			}
			const element = elementIriOf(oneEdge);
			if (element.error) {
				refusalList.push(element.error);
				return;
			}
			lineOrRefusal(lineList, refusalList, meaning.iri, iriOf(slotTerm), `<${element.iri}>`);
		});
		return refusalList.length > 0 ? { lineList: [], refusalList } : { lineList, refusalList };
	};

	return { hubLinesOf, meaningLinesOf };
};

module.exports = { makeMeaningExporter };
