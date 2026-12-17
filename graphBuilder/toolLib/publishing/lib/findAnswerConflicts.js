'use strict';

// A question address asks what this manifest says an element means. That is ambiguous only when one
// subject's answers toward one hub come from two decision blocks: then publishing refuses, naming it.
// (The old publisher could store a chosen default instead; no published manifest ever needed one.)
// What answered is the answer edge's decision block, or the relationship block itself when the edge
// cites none.

const shownConflictCount = 3;

const makeAnswerConflictFinder = () => {
	const sourceSetBySlot = new Map();

	const addAnswerRowList = ({ answerEdgeRowList }) => {
		answerEdgeRowList.forEach(({ subjectStableId, hubSegment, decisionBlockHash, schemaBlockRefId }) => {
			const slotText = `${subjectStableId}\u0000${hubSegment}`;
			if (!sourceSetBySlot.has(slotText)) {
				sourceSetBySlot.set(slotText, new Set());
			}
			sourceSetBySlot.get(slotText).add(decisionBlockHash === null ? `the block ${schemaBlockRefId}` : decisionBlockHash);
		});
	};

	// gives { answerSlotCount, conflictCount, conflictExampleList }
	const finish = () => {
		const conflictList = [...sourceSetBySlot]
			.filter(([, sourceSet]) => sourceSet.size > 1)
			.map(([slotText, sourceSet]) => {
				const [subjectStableId, hubSegment] = slotText.split('\u0000');
				return `${subjectStableId} toward hub ${hubSegment}: ${[...sourceSet].sort().join(' and ')}`;
			});
		return {
			answerSlotCount: sourceSetBySlot.size,
			conflictCount: conflictList.length,
			conflictExampleList: conflictList.slice(0, shownConflictCount),
		};
	};

	return { addAnswerRowList, finish };
};

module.exports = { makeAnswerConflictFinder };
