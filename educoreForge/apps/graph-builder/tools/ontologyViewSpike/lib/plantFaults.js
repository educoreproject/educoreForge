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

module.exports = { plantFaultsIn, plantedVerdictOf, FAULT_LIST };
