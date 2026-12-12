'use strict';

// plantFaults.js — the work order's five planted faults (Phase 1 item 6), put into COPIES of the exported N-Triples lines,
// and the check that each was reported, by name, under the shape that should catch it. The fault list is DATA: each entry
// names what it does, which file it goes into and which shape must report it at the planted node.
//
//   plantFaultsIn({ meaningLineList, claimLineList }) → { meaningLineList, claimLineList, plantedList } | { error }
//       Each fault picks its own node (the first that fits, by file order, never one another fault already used) and
//       changes only that node's lines. A fault that finds no node to plant on is an error, never a silent skip.
//   plantedVerdictOf({ plantedList, watchedFocusReport }) → { plantedCount, reportedCount, lineList }
//       watchedFocusReport is runShapes' { focusIri: [topShape, ...] } over the planted copies.

const EDC = 'https://w3id.org/EDUcore/';
const TRIPLE_PATTERN = /^<([^>]+)> <([^>]+)> (.+) \.$/;

const FAULT_LIST = [
	{ faultName: 'wrong kind', inFile: 'meaning', expectedShape: 'edc:MeaningShape', how: 'a term meaning\'s meaningKind changed to valueMeaning' },
	{ faultName: 'a second hub', inFile: 'meaning', expectedShape: 'edc:MeaningShape', how: 'a meaning given an inHub to the other hub as well' },
	{ faultName: 'a term meaning with a domain', inFile: 'meaning', expectedShape: 'edc:MeaningShape', how: 'a term meaning given a domainSlot' },
	{ faultName: 'a bridge with no judgment', inFile: 'claim', expectedShape: 'edc:BridgeShape', how: 'a bridge\'s reportsJudgment line removed' },
	{ faultName: 'a claim with no one standing behind it', inFile: 'claim', expectedShape: 'edc:AssertionShape', how: 'a declared correspondence\'s declaredIn line removed' },
];

const parsedOf = (lineText) => {
	const matched = lineText.match(TRIPLE_PATTERN);
	return matched ? { subjectIri: matched[1], predicateIri: matched[2], objectText: matched[3] } : undefined;
};

const plantFaultsIn = ({ meaningLineList, claimLineList } = {}) => {
	if (!Array.isArray(meaningLineList) || !Array.isArray(claimLineList)) {
		return { error: 'plantFaults REFUSED: meaningLineList and claimLineList are both required' };
	}
	const meaningCopy = meaningLineList.slice();
	const claimCopy = claimLineList.slice();
	const usedSubjectSet = new Set();
	const plantedList = [];
	const firstLineIndexOf = (lineList, fits) => lineList.findIndex((lineText) => {
		const parsed = parsedOf(lineText);
		return parsed !== undefined && !usedSubjectSet.has(parsed.subjectIri) && fits(parsed);
	});
	const hubIriList = [...new Set(meaningLineList.map(parsedOf).filter((parsed) => parsed && parsed.objectText === `<${EDC}Hub>`).map((parsed) => parsed.subjectIri))];
	const someDomainObjectText = (meaningLineList.map(parsedOf).find((parsed) => parsed && parsed.predicateIri === `${EDC}domainSlot`) || {}).objectText;

	const planterByFaultName = {
		'wrong kind': () => {
			const lineIndex = firstLineIndexOf(meaningCopy, (parsed) => parsed.predicateIri === `${EDC}meaningKind` && parsed.objectText === `<${EDC}termMeaning>`);
			if (lineIndex === -1) {
				return undefined;
			}
			const subjectIri = parsedOf(meaningCopy[lineIndex]).subjectIri;
			meaningCopy[lineIndex] = `<${subjectIri}> <${EDC}meaningKind> <${EDC}valueMeaning> .`;
			return subjectIri;
		},
		'a second hub': () => {
			const lineIndex = firstLineIndexOf(meaningCopy, (parsed) => parsed.predicateIri === `${EDC}inHub`);
			const otherHubIri = lineIndex === -1 ? undefined : hubIriList.find((hubIri) => `<${hubIri}>` !== parsedOf(meaningCopy[lineIndex]).objectText);
			if (otherHubIri === undefined) {
				return undefined;
			}
			const subjectIri = parsedOf(meaningCopy[lineIndex]).subjectIri;
			meaningCopy.push(`<${subjectIri}> <${EDC}inHub> <${otherHubIri}> .`);
			return subjectIri;
		},
		'a term meaning with a domain': () => {
			const lineIndex = firstLineIndexOf(meaningCopy, (parsed) => parsed.predicateIri === `${EDC}meaningKind` && parsed.objectText === `<${EDC}termMeaning>`);
			if (lineIndex === -1 || someDomainObjectText === undefined) {
				return undefined;
			}
			const subjectIri = parsedOf(meaningCopy[lineIndex]).subjectIri;
			meaningCopy.push(`<${subjectIri}> <${EDC}domainSlot> ${someDomainObjectText} .`);
			return subjectIri;
		},
		'a bridge with no judgment': () => {
			const lineIndex = firstLineIndexOf(claimCopy, (parsed) => parsed.predicateIri === `${EDC}reportsJudgment`);
			if (lineIndex === -1) {
				return undefined;
			}
			const subjectIri = parsedOf(claimCopy[lineIndex]).subjectIri;
			claimCopy.splice(lineIndex, 1);
			return subjectIri;
		},
		'a claim with no one standing behind it': () => {
			const lineIndex = firstLineIndexOf(claimCopy, (parsed) => parsed.predicateIri === `${EDC}declaredIn`);
			if (lineIndex === -1) {
				return undefined;
			}
			const subjectIri = parsedOf(claimCopy[lineIndex]).subjectIri;
			claimCopy.splice(lineIndex, 1);
			return subjectIri;
		},
	};

	for (const oneFault of FAULT_LIST) {
		const focusIri = planterByFaultName[oneFault.faultName]();
		if (focusIri === undefined) {
			return { error: `plantFaults REFUSED: found no node to plant '${oneFault.faultName}' on (${oneFault.how}); nothing planted` };
		}
		usedSubjectSet.add(focusIri);
		plantedList.push(Object.assign({ focusIri }, oneFault));
	}
	return { meaningLineList: meaningCopy, claimLineList: claimCopy, plantedList };
};

const plantedVerdictOf = ({ plantedList, watchedFocusReport }) => {
	const lineList = plantedList.map((onePlanted) => {
		const reportedShapeList = watchedFocusReport[onePlanted.focusIri] || [];
		const reported = reportedShapeList.indexOf(onePlanted.expectedShape) !== -1;
		return { reported, lineText: `  ${reported ? 'REPORTED' : 'MISSED  '} ${onePlanted.faultName} (${onePlanted.how}) under ${onePlanted.expectedShape}; shapes reporting it: ${reportedShapeList.join(', ') || 'none'}; at ${onePlanted.focusIri}` };
	});
	return { plantedCount: plantedList.length, reportedCount: lineList.filter((one) => one.reported).length, lineList: lineList.map((one) => one.lineText) };
};

// Phase 1b: one planted fault per shape run at full size after the first five, each into a COPY of that shape's own slice.
//   plantShapeFaultIn({ shapeCurie, lineList }) → { lineList, planted } | { error }
// IS_A_BRIDGE_RELATION_IRI_LIST copies edc:IsABridgeShape-relation's sh:in, so the publisher-claim fault lands on a claim the
// shape's sh:or cannot excuse as a bridge.
const IS_A_BRIDGE_RELATION_IRI_LIST = ['exact', 'close', 'broad', 'narrow', 'related', 'bestMatch', 'alsoAcceptable'].map((localName) => `${EDC}${localName}`);
const PLANTED_NOT_AN_ELEMENT_IRI = 'urn:educore:planted:notAnElement';

const SHAPE_FAULT_LIST = [
	{ faultName: 'a reference cited twice', expectedShape: 'edc:ExternalReferenceShape', how: 'a second citation assertion added from an external reference that already has one' },
	{ faultName: 'a tier no member carries', expectedShape: 'edc:ProvenanceTierShape', how: 'a claim\'s provenanceTier changed to an IRI that is none of the five tiers' },
	{ faultName: 'a declared claim ending at no element', expectedShape: 'edc:PublisherClaimShape', how: 'a non-bridge claim\'s object changed to an untyped IRI' },
	{ faultName: 'a citation leaving a property', expectedShape: 'edc:CitationSubjectShape', how: 'a citation\'s subject changed to the subject of a claim that is not a citation' },
	{ faultName: 'a copied name changed', expectedShape: 'edc:DenormalizedPropertyNameShape', how: 'a meaning\'s propertyName literal changed so it no longer equals its property element\'s name' },
	{ faultName: 'an element with two roles', expectedShape: 'edc:ElementShape', how: 'an element typed with a second role class beside its own' },
	{ faultName: 'a clue with no caveat', expectedShape: 'edc:GraphClueShape', how: 'a clue\'s caveat line removed' },
	{ faultName: 'a judgment given a second relation', expectedShape: 'edc:JudgmentOneRelationShape', how: 'a second assertion reporting a judgment that had one relation, with another relation' },
];

const plantShapeFaultIn = ({ shapeCurie, lineList } = {}) => {
	const oneFault = SHAPE_FAULT_LIST.find((candidate) => candidate.expectedShape === shapeCurie);
	if (oneFault === undefined || !Array.isArray(lineList)) {
		return { error: `plantFaults REFUSED: no planted fault for shape ${JSON.stringify(shapeCurie)}, or no lineList` };
	}
	const lineCopy = lineList.slice();
	const parsedList = lineCopy.map(parsedOf);
	const indexWhere = (fits) => parsedList.findIndex((parsed) => parsed !== undefined && fits(parsed));
	const objectOf = (subjectIri, predicateIri) => {
		const lineIndex = indexWhere((parsed) => parsed.subjectIri === subjectIri && parsed.predicateIri === predicateIri);
		return lineIndex === -1 ? undefined : { lineIndex, objectText: parsedList[lineIndex].objectText };
	};
	const citationIndexOf = () => indexWhere((parsed) => parsed.predicateIri === `${EDC}relation` && parsed.objectText === `<${EDC}cites>` && objectOf(parsed.subjectIri, `${EDC}subject`) !== undefined);
	// the subject of a claim that is not a citation: an element the slice types, but never as an external reference
	const nonCitationSubjectTextOf = () => {
		const lineIndex = indexWhere((parsed) => parsed.predicateIri === `${EDC}subject` && objectOf(parsed.subjectIri, `${EDC}relation`) !== undefined && objectOf(parsed.subjectIri, `${EDC}relation`).objectText !== `<${EDC}cites>`);
		return lineIndex === -1 ? undefined : parsedList[lineIndex].objectText;
	};

	const planterByFaultName = {
		'a reference cited twice': () => {
			const lineIndex = citationIndexOf();
			if (lineIndex === -1) {
				return undefined;
			}
			const assertionIri = parsedList[lineIndex].subjectIri;
			const referenceObjectText = objectOf(assertionIri, `${EDC}subject`).objectText;
			lineCopy.push(`<${assertionIri}/plantedSecondCitation> <${EDC}subject> ${referenceObjectText} .`, `<${assertionIri}/plantedSecondCitation> <${EDC}relation> <${EDC}cites> .`);
			return referenceObjectText.slice(1, -1);
		},
		'a tier no member carries': () => {
			const lineIndex = indexWhere((parsed) => parsed.predicateIri === `${EDC}provenanceTier`);
			if (lineIndex === -1) {
				return undefined;
			}
			const assertionIri = parsedList[lineIndex].subjectIri;
			lineCopy[lineIndex] = `<${assertionIri}> <${EDC}provenanceTier> <${EDC}plantedUnknownTier> .`;
			return assertionIri;
		},
		'a declared claim ending at no element': () => {
			const lineIndex = indexWhere((parsed) => parsed.predicateIri === `${EDC}relation` && IS_A_BRIDGE_RELATION_IRI_LIST.indexOf(parsed.objectText.slice(1, -1)) === -1 && objectOf(parsed.subjectIri, `${EDC}object`) !== undefined);
			if (lineIndex === -1) {
				return undefined;
			}
			const assertionIri = parsedList[lineIndex].subjectIri;
			lineCopy[objectOf(assertionIri, `${EDC}object`).lineIndex] = `<${assertionIri}> <${EDC}object> <${PLANTED_NOT_AN_ELEMENT_IRI}> .`;
			return assertionIri;
		},
		'a citation leaving a property': () => {
			const lineIndex = citationIndexOf();
			if (lineIndex === -1) {
				return undefined;
			}
			const otherSubjectText = nonCitationSubjectTextOf();
			if (otherSubjectText === undefined) {
				return undefined;
			}
			const assertionIri = parsedList[lineIndex].subjectIri;
			lineCopy[objectOf(assertionIri, `${EDC}subject`).lineIndex] = `<${assertionIri}> <${EDC}subject> ${otherSubjectText} .`;
			return assertionIri;
		},
		'a judgment given a second relation': () => {
			const relationTextSetByJudgmentIri = new Map();
			parsedList.forEach((parsed) => {
				if (parsed !== undefined && parsed.predicateIri === `${EDC}reportsJudgment`) {
					const relation = objectOf(parsed.subjectIri, `${EDC}relation`);
					const judgmentIri = parsed.objectText.slice(1, -1);
					relationTextSetByJudgmentIri.set(judgmentIri, (relationTextSetByJudgmentIri.get(judgmentIri) || new Set()).add(relation ? relation.objectText : 'none'));
				}
			});
			const oneRelationEntry = [...relationTextSetByJudgmentIri.entries()].find(([, relationTextSet]) => relationTextSet.size === 1 && !relationTextSet.has('none'));
			if (oneRelationEntry === undefined) {
				return undefined;
			}
			const [judgmentIri, relationTextSet] = oneRelationEntry;
			const otherRelationText = [...relationTextSet][0] === `<${EDC}exact>` ? `<${EDC}close>` : `<${EDC}exact>`;
			lineCopy.push(`<urn:educore:planted:secondRelation> <${EDC}reportsJudgment> <${judgmentIri}> .`, `<urn:educore:planted:secondRelation> <${EDC}relation> ${otherRelationText} .`);
			return judgmentIri;
		},
		'an element with two roles': () => {
			const lineIndex = indexWhere((parsed) => parsed.predicateIri === 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type' && /Element>$/.test(parsed.objectText));
			if (lineIndex === -1) {
				return undefined;
			}
			const elementIri = parsedList[lineIndex].subjectIri;
			const secondRoleText = parsedList[lineIndex].objectText === `<${EDC}PropertyElement>` ? `<${EDC}ClassElement>` : `<${EDC}PropertyElement>`;
			lineCopy.push(`<${elementIri}> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> ${secondRoleText} .`);
			return elementIri;
		},
		'a clue with no caveat': () => {
			const lineIndex = indexWhere((parsed) => parsed.predicateIri === `${EDC}caveat`);
			if (lineIndex === -1) {
				return undefined;
			}
			const clueIri = parsedList[lineIndex].subjectIri;
			lineCopy.splice(lineIndex, 1);
			return clueIri;
		},
		'a copied name changed': () => {
			const lineIndex = indexWhere((parsed) => parsed.predicateIri === `${EDC}propertyName`);
			if (lineIndex === -1) {
				return undefined;
			}
			const meaningIri = parsedList[lineIndex].subjectIri;
			lineCopy[lineIndex] = `<${meaningIri}> <${EDC}propertyName> "planted wrong name" .`;
			return meaningIri;
		},
	};

	const plantedFocusIri = planterByFaultName[oneFault.faultName]();
	if (plantedFocusIri === undefined) {
		return { error: `plantFaults REFUSED: found no node to plant '${oneFault.faultName}' on (${oneFault.how}); nothing planted` };
	}
	return { lineList: lineCopy, planted: Object.assign({ focusIri: plantedFocusIri }, oneFault) };
};

module.exports = { plantFaultsIn, plantedVerdictOf, FAULT_LIST, plantShapeFaultIn, SHAPE_FAULT_LIST };
