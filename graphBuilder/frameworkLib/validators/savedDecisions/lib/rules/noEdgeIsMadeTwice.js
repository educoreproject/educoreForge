'use strict';

const { placeOfRecord } = require('../placeOfRecord');

// The edge starts at the element, or at each place where the element is used if the record names them.
const rule = ({ structure: { decisionRecordList } }) => {
	const seenEdges = new Set();
	return decisionRecordList.flatMap((record, index) => {
		const { subjectStableId, instanceStableIdList, predicate, objectStableId } = record;
		if (objectStableId === null) {
			return [];
		}
		return (instanceStableIdList || [subjectStableId])
			.map((fromStableId) => ({ fromStableId, edgeText: JSON.stringify([fromStableId, predicate, objectStableId]) }))
			.filter(({ edgeText }) => seenEdges.has(edgeText) || !seenEdges.add(edgeText))
			.map(({ fromStableId }) => ({
				detail: `It is ${fromStableId} ${predicate} ${objectStableId}.`,
				where: placeOfRecord(record, index),
			}));
	});
};

module.exports = rule;
