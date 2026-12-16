'use strict';

// SIBLING CODE, ON PURPOSE (TQ, 2026-12-16). The educore website's Rosetta, which helps a person find a matching element,
// does this same work with its own search, question and judge (educore/system/code/server/lib/standards-query/rosetta/,
// retrieveCandidates.js and rosettaJudgeEngine.js). The two projects never depend on each other's code, and their judges
// need not agree. But they are one idea: when you make something better here, think whether Rosetta wants it too, and
// the reverse.

// Compares the texts of an element with the texts of the target. The cards near the best ones get
// votes, and the cards with the most votes are the candidates.

const { isDeepStrictEqual } = require('util');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { readVectors, cosineOf, findModelFault } = require('../shared/vectorIndex');
const { readCardLinks } = require('../shared/cardLinks');
const { checkSettings, isCount, isCosine } = require('../shared/checkSettings');
const { readTexts, readSearchedTexts, makeHitFinder } = require('./lib/textHits');
const { countCardVotes } = require('./lib/cardVotes');
const { readNeighbours, makeClassNamer, addNeighbourVotes } = require('./lib/neighbourVotes');
const knownNeighbourVote = require('./neighbourVote.json');

const searchName = 'embedTextVote-v1';

const isRightByName = {
	hitsPerText: isCount,
	minScore: isCosine,
	k: isCount,
	neighbourVote: (setting) => setting === null || isDeepStrictEqual(setting, knownNeighbourVote),
};

const compareVotes = (left, right) =>
	right.votes - left.votes ||
	right.neighbourShare - left.neighbourShare ||
	right.cardScore - left.cardScore ||
	right.bestHitScore - left.bestHitScore ||
	(left.cardId < right.cardId ? -1 : 1);

const moduleFunction = () => () => {
	const describeSearch = ({ searchSettings }, callback) => {
		const fault = checkSettings({ searchName, searchSettings, isRightByName });
		if (fault) {
			callback(fault);
			return;
		}
		callback('', {
			mappingMethod: searchSettings.neighbourVote
				? 'semapv:CompositeMatching'
				: 'semapv:SemanticSimilarityThresholdMatching',
		});
	};

	const findCandidates = (request, callback) => {
		const { searchSettings, elementStableIdList, sourceBlock, targetBlock, getVectorList } = request;
		const { hitsPerText, minScore, k, neighbourVote } = searchSettings;
		const { textIdListByHolderId, holderIdListByTextId } = readTexts({ block: sourceBlock });
		const holderListByTextId = readSearchedTexts({ block: targetBlock });
		const cardLinks = readCardLinks({ targetBlock });
		const taskList = new taskListPlus();

		// --------------------------------------------------
		// READ THE VECTORS

		taskList.push((args, next) => next(findModelFault({ sourceBlock, targetBlock }), args));

		const readVectorsTask = ({ resultName, nodeList }) => (args, next) => {
			readVectors({ nodeList, getVectorList }, (err, result) =>
				next(err, err ? args : { ...args, [resultName]: result.vectorByStableId }),
			);
		};
		const nodesOf = (block, textIds) => [...textIds].map((textId) => block.nodeByStableId.get(textId));

		taskList.push(
			readVectorsTask({
				resultName: 'sourceVectorByTextId',
				nodeList: nodesOf(sourceBlock, holderIdListByTextId.keys()),
			}),
		);
		taskList.push(
			readVectorsTask({
				resultName: 'targetVectorByTextId',
				nodeList: nodesOf(targetBlock, holderListByTextId.keys()),
			}),
		);
		taskList.push(
			readVectorsTask({ resultName: 'vectorByCardId', nodeList: cardLinks.cardList }),
		);

		// --------------------------------------------------
		// FIND EACH ELEMENT'S CANDIDATES

		taskList.push((args, next) => {
			const { sourceVectorByTextId, targetVectorByTextId, vectorByCardId } = args;
			const { findHits } = makeHitFinder({
				sourceVectorByTextId,
				targetVectorByTextId,
				holderListByTextId,
				hitsPerText,
				minScore,
			});
			const textsOf = (nodeId) => textIdListByHolderId.get(nodeId) || [];
			const findHitsOfNode = (nodeId) => textsOf(nodeId).map(findHits);

			const { neighboursOf } = neighbourVote ? readNeighbours({ block: sourceBlock, neighbourVote }) : {};
			const { classesNamedBy } = makeClassNamer({ cardLinks, findHitsOfNode });

			const countVotes = (stableId) => {
				const voteList = countCardVotes({ hitListByText: findHitsOfNode(stableId), cardLinks });
				return neighbourVote
					? addNeighbourVotes({
							voteList,
							neighbours: neighboursOf(stableId),
							cardLinks,
							classesNamedBy,
						})
					: voteList.map((vote) => ({ ...vote, neighbourShare: 0 }));
			};

			const scoreCard = ({ stableId, cardId }) =>
				Math.max(
					...textsOf(stableId).map((textId) =>
						cosineOf(sourceVectorByTextId.get(textId), vectorByCardId.get(cardId)),
					),
				);

			const findFor = (stableId) =>
				countVotes(stableId)
					.map((vote) => ({ ...vote, cardScore: scoreCard({ stableId, cardId: vote.cardId }) }))
					.sort(compareVotes)
					.slice(0, k)
					.map(({ cardId }) => cardId);

			const candidateListByStableId = Object.fromEntries(
				elementStableIdList.map((stableId) => [stableId, findFor(stableId)]),
			);
			next('', { ...args, candidateListByStableId });
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			callback('', { candidateListByStableId: args.candidateListByStableId });
		});
	};

	return { describeSearch, findCandidates };
};

module.exports = moduleFunction();
