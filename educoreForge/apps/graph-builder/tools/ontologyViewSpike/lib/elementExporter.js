'use strict';

// elementExporter.js — one element (a ForgedNode with an element role) becomes its view lines for one shape's slice
// (ontology forge Phase 1b): its rdf:type from its role, when the slice uses that role's class (edc:ExternalReferenceShape
// targets every external reference, cited or not), and its skos:prefLabel from the node's name, when the slice uses it
// (edc:DenormalizedPropertyNameShape compares it with the meaning's copied name), and its edc:elementOf, the view-only
// address of the standard version its _source names, when the slice uses it (edc:ElementShape). The address comes from
// edcUri.mint only;
// an element it cannot address is refused by name and writes no line. PURE and synchronous.
//
//   makeElementExporter({ viewRules, standardVersionBySourceKey, termCurieSet })
//     → { error } | { elementLinesOf({ stableId, source, role, name }) → { lineList, refusalList } }

const path = require('path');
const viewRulesLib = require(path.join(__dirname, 'viewRules'));
const viewIri = require(path.join(__dirname, 'viewIri'));
const ntriples = require(path.join(__dirname, 'ntriples'));

const RDF_TYPE_IRI = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const SKOS_PREF_LABEL_IRI = 'http://www.w3.org/2004/02/skos/core#prefLabel';

const makeElementExporter = ({ viewRules, standardVersionBySourceKey, termCurieSet } = {}) => {
	if (!viewRules || !standardVersionBySourceKey || !(termCurieSet instanceof Set)) {
		return { error: 'elementExporter REFUSED: viewRules, standardVersionBySourceKey and termCurieSet are all required' };
	}
	const roleClassIriByRoleValue = viewRulesLib.roleClassIriByRoleValueOf(viewRules);
	const roleClassCurieByRoleValue = {};
	viewRules.ruleList.filter((oneRow) => oneRow.carrier.carrierKind === 'nodeRoleValue' && oneRow.term !== 'edc:StandardLayer').forEach((oneRow) => {
		roleClassCurieByRoleValue[oneRow.carrier.roleValue] = oneRow.term;
	});

	const elementLinesOf = (oneElement) => {
		const lineList = [];
		const refusalList = [];
		const standardVersion = standardVersionBySourceKey[oneElement.source];
		if (standardVersion === undefined) {
			return { lineList, refusalList: [`elementExporter REFUSED: element ${oneElement.stableId} names _source ${JSON.stringify(oneElement.source)}, which no StandardDefinition.sourceKey carries`] };
		}
		if (roleClassIriByRoleValue[oneElement.role] === undefined) {
			return { lineList, refusalList: [`elementExporter REFUSED: element ${oneElement.stableId} has role ${JSON.stringify(oneElement.role)}, which is no element role in the view rule`] };
		}
		const element = viewIri.elementIriFor({ sourceKey: oneElement.source, standardVersion, stableId: oneElement.stableId });
		if (element.error) {
			return { lineList, refusalList: [element.error] };
		}
		const add = (predicateIri, objectTermText) => {
			const made = ntriples.tripleLineOf(element.iri, predicateIri, objectTermText);
			if (made.error) {
				refusalList.push(made.error);
				return;
			}
			lineList.push(made.lineText);
		};
		if (termCurieSet.has(roleClassCurieByRoleValue[oneElement.role])) {
			add(RDF_TYPE_IRI, `<${roleClassIriByRoleValue[oneElement.role]}>`);
		}
		if (termCurieSet.has('edc:elementOf')) {
			const standardVersionIri = viewIri.standardVersionViewIriFor({ sourceKey: oneElement.source, version: standardVersion });
			if (standardVersionIri.error) {
				refusalList.push(standardVersionIri.error);
			} else {
				add(`${viewRulesLib.EDC_NAMESPACE}elementOf`, `<${standardVersionIri.iri}>`);
			}
		}
		if (termCurieSet.has('skos:prefLabel') && typeof oneElement.name === 'string') {
			add(SKOS_PREF_LABEL_IRI, ntriples.plainLiteralTermOf(oneElement.name).termText);
		}
		return refusalList.length > 0 ? { lineList: [], refusalList } : { lineList, refusalList };
	};

	return { elementLinesOf };
};

module.exports = { makeElementExporter };
