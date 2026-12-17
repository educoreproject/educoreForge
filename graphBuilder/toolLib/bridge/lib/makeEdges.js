'use strict';

// The edges that a run's decisions stand for. One from each record that has a target, or one from
// each place where the element is used.

const { sha256 } = require('./compactText');
const { writeAssertionId, writePredicateAddress } = require('../../../frameworkLib/addresses/writeAssertionId');
const edgeTypeByPredicate = require('./edgeTypeByPredicate.json');

const statedEdgeType = 'DECLARED_CORRESPONDENCE';

// --------------------------------------------------
// WHAT ONLY ONE KIND OF LINK SAYS

// A judge may have none of these.
const judgeNumberNameList = ['judgePickConfidence', 'judgeTopProbability', 'judgeRunnerUpMargin'];

const describeJudgedLink = ({ record, instanceStableId }) => {
	const { judge, predicate, predicateAssertedBy, confidence, subjectStableId } = record;
	const { judgeSummary } = judge;
	const numberNameList = judgeNumberNameList.filter((name) => judgeSummary[name] !== undefined);
	return {
		predicate,
		predicateAssertedBy,
		judgeIdentity: judge.judgeModel,
		...Object.fromEntries(numberNameList.map((name) => [name, judgeSummary[name]])),
		mappingConfidence: confidence,
		mappingRationale: judge.rationale,
		objectMatchField: 'EDUcoreHub:semanticSimilarity',
		rendererVersion: judge.rendererVersion,
		...(instanceStableId && { judgedSubjectStableId: subjectStableId }),
	};
};

const describeStatedLink = ({ record, pair }) => ({
	sourcePredicate: record.predicate,
	declaredBy: pair.source.sourceName,
	provenanceTier: 'spec-authoritative',
});

const formByProducer = {
	inferred: {
		describeLink: describeJudgedLink,
		readEdgeType: ({ predicate }) => edgeTypeByPredicate[predicate],
	},
	authored: {
		describeLink: describeStatedLink,
		readEdgeType: () => statedEdgeType,
	},
};

// --------------------------------------------------
// ONE EDGE

const makeEdge = ({ record, instanceStableId, predicateAddress, pair, linkFacts, decisionBlockHash }) => {
	const { source, target } = pair;
	const { producer, matchBasis, mappingSource } = linkFacts;
	const { subjectStableId, objectStableId, predicate } = record;
	const { describeLink, readEdgeType } = formByProducer[producer];
	const fromStableId = instanceStableId || subjectStableId;

	const matchPartList = [decisionBlockHash, subjectStableId, predicate, objectStableId];
	if (instanceStableId) {
		matchPartList.push(instanceStableId);
	}

	return {
		edgeType: readEdgeType({ predicate }),
		fromStableId,
		toStableId: objectStableId,
		fromSourceName: source.sourceName,
		toSourceName: target.sourceName,
		propertyByName: {
			mappingKind: producer,
			matchBasis,
			resolution: record.resolution,
			mappingSource,
			mappingMethod: record.mappingMethod,
			subjectSource: source.sourceName,
			subjectVersion: source.version,
			objectSource: target.sourceName,
			objectVersion: target.version,
			attestationChannelList: record.attestationChannelList,
			decisionBlockHash,
			matchId: sha256(matchPartList.join('\n')),
			assertionId: writeAssertionId({
				decisionBlockHash,
				fromNode: { ...source, stableId: fromStableId },
				predicateAddress,
				toNode: { ...target, stableId: objectStableId },
			}),
			...describeLink({ record, pair, instanceStableId }),
		},
	};
};

// --------------------------------------------------
// ALL OF THEM: gives { error, edgeList }

const makeEdges = ({ decisionRecordList, pair, linkFacts, decisionBlockHash }) => {
	const linkedList = decisionRecordList
		.filter(({ objectStableId }) => objectStableId !== null)
		.map((record) => ({ record, ...writePredicateAddress(record) }));

	const unaddressed = linkedList.find(({ error }) => error);
	if (unaddressed) {
		return { error: `${unaddressed.record.subjectStableId}: ${unaddressed.error}` };
	}

	const edgeList = linkedList.flatMap(({ record, predicateAddress }) =>
		(record.instanceStableIdList || [null]).map((instanceStableId) =>
			makeEdge({ record, instanceStableId, predicateAddress, pair, linkFacts, decisionBlockHash }),
		),
	);
	return { error: '', edgeList };
};

module.exports = { makeEdges };
