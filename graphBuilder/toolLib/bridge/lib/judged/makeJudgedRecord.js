'use strict';

// What is kept of one subject: what was offered, what the judge said, and which card that means.

const { compareText } = require('../../../../frameworkLib/compareText');
const {
	confidenceByCategory,
} = require('../../../../frameworkLib/validators/savedDecisions/savedDecisions.specification.json');

const makeCommonFields = ({ subjectEntry, pairing }) => {
	const { stableId, contextName, instanceStableIdList } = subjectEntry;
	return {
		subjectStableId: stableId,
		objectStableId: null,
		predicate: null,
		keyPoolStableIdList: [],
		targetKey: `retrieval:${stableId}`,
		targetCanonicalKeyList: [],
		suppliedTupleByTarget: {},
		attestationChannelList: [`retrieval:${pairing.subjectLabel}`],
		assertingSubjectList: [],
		sourceLabelList: [],
		judgedReason: 'retrieval',
		lossyEcho: false,
		remodelApplied: null,
		sourceDomainSuperseded: null,
		...(contextName && { judgmentPartitionLabel: contextName }),
		...(instanceStableIdList && { instanceStableIdList: [...instanceStableIdList].sort(compareText) }),
	};
};

const makeRecordWithoutCandidate = ({ subjectEntry, pairing }) => ({
	...makeCommonFields({ subjectEntry, pairing }),
	classification: 'orphan',
	reason: 'noCandidate',
	filteredPoolStableIdList: [],
	resolution: null,
});

const listCollapsedCards = ({ stableIdListByNumber }) =>
	Object.values(stableIdListByNumber)
		.filter((stableIdList) => stableIdList.length > 1)
		.map((stableIdList) => ({ shownStableId: stableIdList[0], stableIdList }));

const makeJudgedRecord = ({
	subjectEntry,
	candidateStableIdList,
	question,
	judgeAnswer,
	judgeKind,
	mappingMethod,
	pairing,
}) => {
	const { promptHash, rendererVersion, stableIdListByNumber } = question;
	const { choice, category, judgeSummary, predicate, rationale } = judgeAnswer;
	const isNone = choice === 'NONE';
	const cardCollapseList = listCollapsedCards({ stableIdListByNumber });

	return {
		...makeCommonFields({ subjectEntry, pairing }),
		classification: 'judged',
		abstained: isNone,
		objectStableId: isNone ? null : stableIdListByNumber[choice][0],
		predicate: isNone ? null : predicate,
		predicateAssertedBy: isNone ? null : 'judge',
		confidence: isNone ? null : confidenceByCategory[category],
		judge: {
			category,
			choice,
			judgeModel: judgeKind,
			judgeSummary,
			predicate,
			promptHash,
			rationale,
			rendererVersion,
		},
		filteredPoolStableIdList: [...candidateStableIdList].sort(compareText),
		renderedPoolStableIdList: Object.values(stableIdListByNumber).map(([shownStableId]) => shownStableId),
		...(cardCollapseList.length > 0 && { cardCollapseList }),
		sourceLabel: null,
		sourceSideMismatch: null,
		mappingMethod,
		resolution: 'judged',
	};
};

module.exports = { makeJudgedRecord, makeRecordWithoutCandidate };
