'use strict';

// Links inside one family: standards whose own files use each other's terms. They are part of the
// standards' structure, so there is nothing to decide and no decision is saved.

const { readStatedLinks } = require('./readStatedLinks');

const makeFamilyEdge = ({ statedLink, pairing, pair }) => {
	const { subjectStableId, targetStableId, edgeType, direction, foundAt } = statedLink;
	const subjectEnd = { stableId: subjectStableId, sourceName: pair.source.sourceName };
	const targetEnd = { stableId: targetStableId, sourceName: pair.target.sourceName };
	const [fromEnd, toEnd] =
		direction === 'sourceToTarget' ? [subjectEnd, targetEnd] : [targetEnd, subjectEnd];
	return {
		edgeType,
		fromStableId: fromEnd.stableId,
		toStableId: toEnd.stableId,
		fromSourceName: fromEnd.sourceName,
		toSourceName: toEnd.sourceName,
		propertyByName: {
			bridgeAuthored: true,
			crossRefLocator: foundAt,
			provenanceTier: 'structural',
			provenanceSource: pairing.provenanceSource,
		},
	};
};

// Two references can stand for the same edge. The first one's locator is kept.
const keepFirstOfEach = (edgeList) => {
	const edgeByEnds = new Map();
	edgeList.forEach((edge) => {
		const endsText = [edge.fromStableId, edge.edgeType, edge.toStableId].join('\n');
		if (!edgeByEnds.has(endsText)) {
			edgeByEnds.set(endsText, edge);
		}
	});
	return [...edgeByEnds.values()];
};

const findFamilyLinks = ({ callPlugin, pairing, pair }, callback) => {
	readStatedLinks({ callPlugin, pairing, pair }, (err, result) => {
		if (err) {
			callback(err);
			return;
		}
		const { statedLinkList } = result;
		const foundList = statedLinkList.filter(({ targetStableId }) => targetStableId !== null);
		callback('', {
			edgeList: keepFirstOfEach(
				foundList.map((statedLink) => makeFamilyEdge({ statedLink, pairing, pair })),
			),
			linkFacts: { producer: 'structural' },
			linkCounts: {
				subjectCount: statedLinkList.length,
				pickedCount: foundList.length,
				noneCount: 0,
				unresolvedCount: statedLinkList.length - foundList.length,
			},
			answerCounts: { savedAnswerCount: 0, askedCount: 0, dollars: 0 },
		});
	});
};

module.exports = { findFamilyLinks };
