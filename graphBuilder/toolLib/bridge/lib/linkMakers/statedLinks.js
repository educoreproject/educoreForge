'use strict';

// Links that the source itself states. No judge is needed, only the target's word for which of its
// nodes is meant.

const { readStatedLinks } = require('./readStatedLinks');

const rendererVersionWithoutQuestion = 'bridgeEvidenceRenderer-v1';

const makeStatedRecord = ({ subjectStableId, statedTarget, sourcePredicate, foundAt, targetStableId }) => {
	const isFound = targetStableId !== null;
	const targetText = JSON.stringify({ canonicalKey: statedTarget });
	return {
		subjectStableId,
		objectStableId: targetStableId,
		predicate: isFound ? sourcePredicate : null,
		filteredPoolStableIdList: isFound ? [targetStableId] : [],
		keyPoolStableIdList: isFound ? [targetStableId] : [],
		targetKey: targetText,
		targetCanonicalKeyList: [statedTarget],
		suppliedTupleByTarget: { [statedTarget]: { canonicalKey: statedTarget } },
		attestationChannelList: [foundAt],
		assertingSubjectList: [subjectStableId],
		sourceLabelList: [sourcePredicate],
		judgedReason: null,
		lossyEcho: false,
		remodelApplied: null,
		sourceDomainSuperseded: null,
		...(isFound
			? {
					classification: 'specified',
					predicateAssertedBy: 'source',
					sourceLabel: sourcePredicate,
					mappingMethod: 'semapv:ManualMappingCuration',
					resolution: 'specified',
				}
			: { classification: 'orphan', reason: 'noCardUnderKey', resolution: null }),
	};
};

const findStatedLinks = ({ callPlugin, pairing, pair }, callback) => {
	readStatedLinks({ callPlugin, pairing, pair }, (err, result) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', {
			decisionRecordList: result.statedLinkList.map(makeStatedRecord),
			linkFacts: {
				producer: 'authored',
				matchBasis: pairing.matchBasis,
				mappingSource: `declared-${pairing.pairingName}`,
				rendererVersion: rendererVersionWithoutQuestion,
				judgeKind: 'none',
				judgeSettings: null,
			},
			answerCounts: { savedAnswerCount: 0, askedCount: 0, dollars: 0 },
		});
	});
};

module.exports = { findStatedLinks };
