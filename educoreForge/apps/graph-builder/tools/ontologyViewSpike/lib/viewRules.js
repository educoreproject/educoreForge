'use strict';

// viewRules.js — the view rule (graphViewRules.json) read, checked against the Turtle's own facts (lib/turtleFacts.py output),
// and answered from. PURE and synchronous: every function RETURNS { error } or its result, never throws.
//
//   rulesRefusalFor(viewRules)                 → '' | reason       every row well-formed; carrierKind from the rules' own list
//   coverageOf(viewRules, turtleFacts)         → { termWithNoRowList }   every term the active shapes use must have a row
//   turtleDisagreementListOf(viewRules, turtleFacts) → [text]     each supplied annotation is read back from the Turtle
//   summaryOf(viewRules)                       → { rowCount, readFromTurtleCount, notInTurtleCount }
//   roleClassIriByRoleValueOf(viewRules)       → { DmeClass: 'https://w3id.org/EDUcore/ClassElement', ... }
//   memberIriForNotation({ turtleFacts, memberClass, storedText }) → { memberIri } | { error }   the fixed-list rule
//   rowFor(viewRules, termCurie)               → row | undefined
//   notProducibleEntryFor(viewRules, refusalText) → entry | undefined   which named not-producible case a refusal is: its
//       refusalPattern is in the text and, where the entry has one, its refusalQualifierPattern (a regular expression) matches
//   leftOutVerdictOf({ viewRules, graphName, leftOutCountByEntryName, rowFamily }) → { agrees, lineList }   exact expected
//       counts; rowFamily 'claim' or 'element' names which expectation (expectedLeftOut<Claim|Element>CountByGraph) applies

const EDC_NAMESPACE = 'https://w3id.org/EDUcore/';

const iriOfCurie = (curieText) => (curieText.indexOf('edc:') === 0 ? `${EDC_NAMESPACE}${curieText.slice(4)}` : curieText);

const rulesRefusalFor = (viewRules) => {
	if (!viewRules || !Array.isArray(viewRules.ruleList) || !Array.isArray(viewRules.carrierKindList) || typeof viewRules.annotationFieldByAnnotation !== 'object') {
		return 'viewRules REFUSED: graphViewRules.json needs ruleList, carrierKindList and annotationFieldByAnnotation';
	}
	const seenTermSet = new Set();
	for (const oneRow of viewRules.ruleList) {
		if (typeof oneRow.term !== 'string' || ['class', 'property', 'individual'].indexOf(oneRow.termKind) === -1) {
			return `viewRules REFUSED: a row has no term or an unknown termKind: ${JSON.stringify(oneRow).slice(0, 200)}`;
		}
		if (seenTermSet.has(oneRow.term)) {
			return `viewRules REFUSED: two rows for ${oneRow.term}`;
		}
		seenTermSet.add(oneRow.term);
		if (!oneRow.carrier || viewRules.carrierKindList.indexOf(oneRow.carrier.carrierKind) === -1) {
			return `viewRules REFUSED: ${oneRow.term} has carrierKind ${JSON.stringify(oneRow.carrier && oneRow.carrier.carrierKind)}, not one of ${viewRules.carrierKindList.join(', ')}`;
		}
		if (!Array.isArray(oneRow.turtleSuppliesList) || !Array.isArray(oneRow.missingFromTurtleList)) {
			return `viewRules REFUSED: ${oneRow.term} needs turtleSuppliesList and missingFromTurtleList (either may be empty, neither absent)`;
		}
		const vagueMissing = oneRow.missingFromTurtleList.find((oneMissing) => typeof oneMissing.fact !== 'string' || oneMissing.fact.length < 20 || typeof oneMissing.proposedAnnotation !== 'string' || oneMissing.proposedAnnotation.length < 10);
		if (vagueMissing !== undefined) {
			return `viewRules REFUSED: ${oneRow.term} has a missing-from-Turtle entry without a specific fact and proposed annotation: ${JSON.stringify(vagueMissing)}`;
		}
		if (oneRow.turtleSuppliesList.length === 0 && oneRow.missingFromTurtleList.length === 0) {
			return `viewRules REFUSED: ${oneRow.term} says neither what the Turtle supplies nor what it lacks`;
		}
	}
	if (!Array.isArray(viewRules.furtherShapeList) || viewRules.furtherShapeList.some((shapeCurie) => typeof shapeCurie !== 'string' || shapeCurie.indexOf('edc:') !== 0)) {
		return 'viewRules REFUSED: the view rule file needs furtherShapeList, the edc: shapes Phase 1b runs under this ontology version';
	}
	if (!Array.isArray(viewRules.notProducibleList)) {
		return 'viewRules REFUSED: graphViewRules.json needs notProducibleList (it may be empty, never absent)';
	}
	const seenNameSet = new Set();
	const sharedPatternList = viewRules.notProducibleList.map((oneEntry) => oneEntry.refusalPattern).filter((patternText, patternIndex, patternList) => patternList.indexOf(patternText) !== patternIndex);
	const ambiguousEntry = viewRules.notProducibleList.find((oneEntry) => sharedPatternList.indexOf(oneEntry.refusalPattern) !== -1 && typeof oneEntry.refusalQualifierPattern !== 'string');
	if (ambiguousEntry !== undefined) {
		return `viewRules REFUSED: not-producible entry ${JSON.stringify(ambiguousEntry.name)} shares its refusalPattern with another entry and has no refusalQualifierPattern to tell them apart`;
	}
	for (const oneEntry of viewRules.notProducibleList) {
		const vagueFieldList = ['reason', 'fact', 'reachesViewBy', 'whatTheExporterDoes', 'cure'].filter((fieldName) => typeof oneEntry[fieldName] !== 'string' || oneEntry[fieldName].length < 20);
		if (typeof oneEntry.name !== 'string' || seenNameSet.has(oneEntry.name) || !seenTermSet.has(oneEntry.term) || typeof oneEntry.refusalPattern !== 'string' || oneEntry.refusalPattern.length === 0 || typeof oneEntry.expectedLeftOutClaimCountByGraph !== 'object' || vagueFieldList.length > 0) {
			return `viewRules REFUSED: a not-producible entry needs a unique name, a term with a row, a refusalPattern, and a specific ${vagueFieldList.join(', ') || 'fact, reachesViewBy, whatTheExporterDoes and cure'}: ${JSON.stringify(oneEntry).slice(0, 200)}`;
		}
		seenNameSet.add(oneEntry.name);
	}
	return '';
};

const coverageOf = (viewRules, turtleFacts) => {
	const rowTermSet = new Set(viewRules.ruleList.map((oneRow) => oneRow.term));
	return { termWithNoRowList: turtleFacts.termList.map((oneTerm) => oneTerm.term).filter((termCurie) => !rowTermSet.has(termCurie)) };
};

const turtleDisagreementListOf = (viewRules, turtleFacts) => {
	const disagreementList = [];
	viewRules.ruleList.forEach((oneRow) => {
		oneRow.turtleSuppliesList.forEach((oneSupplied) => {
			const fieldName = viewRules.annotationFieldByAnnotation[oneSupplied.annotation];
			const termCurie = oneSupplied.onTerm || oneRow.term;
			if (fieldName === undefined) {
				// an annotation with no field of its own is read from the general map (0.2's view rule as data)
				const annotationRow = turtleFacts.annotationByTerm[termCurie];
				const generalValueList = annotationRow && annotationRow.annotationValueListByProperty ? annotationRow.annotationValueListByProperty[oneSupplied.annotation] : undefined;
				if (!Array.isArray(generalValueList) || generalValueList.indexOf(oneSupplied.annotationValue) === -1) {
					disagreementList.push(`${oneRow.term}: the rule says ${termCurie} ${oneSupplied.annotation} ${JSON.stringify(oneSupplied.annotationValue)}; the Turtle says ${JSON.stringify(generalValueList)}`);
				}
				return;
			}
			if (fieldName === 'notation') {
				const member = turtleFacts.notationMemberList.find((oneMember) => oneMember.member === termCurie);
				if (!member || member.notation !== oneSupplied.annotationValue) {
					disagreementList.push(`${oneRow.term}: the Turtle's skos:notation is ${JSON.stringify(member && member.notation)}, the rule says ${JSON.stringify(oneSupplied.annotationValue)}`);
				}
				return;
			}
			const annotationRow = turtleFacts.annotationByTerm[termCurie];
			const valueList = annotationRow ? annotationRow[fieldName] : undefined;
			if (!Array.isArray(valueList) || valueList.indexOf(oneSupplied.annotationValue) === -1) {
				disagreementList.push(`${oneRow.term}: the rule says ${termCurie} ${oneSupplied.annotation} ${JSON.stringify(oneSupplied.annotationValue)}; the Turtle says ${JSON.stringify(valueList)}`);
			}
		});
	});
	return disagreementList;
};

const summaryOf = (viewRules) => {
	const readFromTurtleCount = viewRules.ruleList.filter((oneRow) => oneRow.missingFromTurtleList.length === 0).length;
	return { rowCount: viewRules.ruleList.length, readFromTurtleCount, notInTurtleCount: viewRules.ruleList.length - readFromTurtleCount, notProducibleNameList: viewRules.notProducibleList.map((oneEntry) => oneEntry.name) };
};

// notProducibleEntryFor — the named not-producible entry a refusal is an instance of, or undefined (an UNEXPLAINED refusal)
// leftOutVerdictOf — the claims left out under each named entry against that entry's EXACT expectation for this graph. A
// different count, an entry with no expectation for this graph, or a count under a name no entry carries, is a difference.
const EXPECTATION_FIELD_BY_ROW_FAMILY = { claim: 'expectedLeftOutClaimCountByGraph', element: 'expectedLeftOutElementCountByGraph' };
const leftOutVerdictOf = ({ viewRules, graphName, leftOutCountByEntryName, rowFamily }) => {
	const expectationFieldName = EXPECTATION_FIELD_BY_ROW_FAMILY[rowFamily];
	if (expectationFieldName === undefined) {
		return { agrees: false, lineList: [`leftOutVerdictOf REFUSED: rowFamily ${JSON.stringify(rowFamily)} is none of ${Object.keys(EXPECTATION_FIELD_BY_ROW_FAMILY).join(', ')}`] };
	}
	const lineList = [];
	let agrees = true;
	viewRules.notProducibleList.forEach((oneEntry) => {
		const expectedCount = (oneEntry[expectationFieldName] || {})[graphName];
		const measuredCount = leftOutCountByEntryName[oneEntry.name] || 0;
		if (!Number.isInteger(expectedCount)) {
			agrees = false;
			lineList.push(`${oneEntry.name}: ${measuredCount} ${rowFamily}s left out; DIFFERS: the rule states no expected ${rowFamily} count for graph ${graphName}`);
			return;
		}
		if (measuredCount !== expectedCount) {
			agrees = false;
		}
		lineList.push(`${oneEntry.name}: ${measuredCount} ${rowFamily}s left out, expected ${expectedCount}: ${measuredCount === expectedCount ? 'agrees' : 'DIFFERS'}`);
	});
	Object.keys(leftOutCountByEntryName).filter((entryName) => !viewRules.notProducibleList.some((oneEntry) => oneEntry.name === entryName)).forEach((entryName) => {
		agrees = false;
		lineList.push(`${entryName}: ${leftOutCountByEntryName[entryName]} left out under a name no notProducibleList entry carries: DIFFERS`);
	});
	return { agrees, lineList };
};

const notProducibleEntryFor = (viewRules, refusalText) => viewRules.notProducibleList.find((oneEntry) => String(refusalText).indexOf(oneEntry.refusalPattern) !== -1 && (typeof oneEntry.refusalQualifierPattern !== 'string' || new RegExp(oneEntry.refusalQualifierPattern).test(String(refusalText))));

const roleClassIriByRoleValueOf = (viewRules) => viewRules.ruleList
	.filter((oneRow) => oneRow.carrier.carrierKind === 'nodeRoleValue' && oneRow.term !== 'edc:StandardLayer')
	.reduce((soFar, oneRow) => ({ ...soFar, [oneRow.carrier.roleValue]: iriOfCurie(oneRow.term) }), {});

const memberIriForNotation = ({ turtleFacts, memberClass, storedText }) => {
	const matchList = turtleFacts.notationMemberList.filter((oneMember) => oneMember.notation === storedText && oneMember.classList.indexOf(memberClass) !== -1);
	if (matchList.length !== 1) {
		return { error: `viewRules REFUSED: the stored string ${JSON.stringify(storedText)} is the skos:notation of ${matchList.length} members of ${memberClass} (must be exactly 1)` };
	}
	return { memberIri: matchList[0].iri };
};

const rowFor = (viewRules, termCurie) => viewRules.ruleList.find((oneRow) => oneRow.term === termCurie);

module.exports = { rulesRefusalFor, notProducibleEntryFor, leftOutVerdictOf, coverageOf, turtleDisagreementListOf, summaryOf, roleClassIriByRoleValueOf, memberIriForNotation, rowFor, iriOfCurie, EDC_NAMESPACE };
