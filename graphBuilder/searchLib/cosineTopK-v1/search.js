'use strict';

// Compares each element's own vector with the target's property cards. For a standard whose elements
// have one text each.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { readVectors, findNearest, findModelFault } = require('../shared/vectorIndex');
const { readCardLinks } = require('../shared/cardLinks');
const { checkSettings, isCount, isCosine } = require('../shared/checkSettings');

const searchName = 'cosineTopK-v1';

const isRightByName = {
	minScore: isCosine,
	k: isCount,
};

const moduleFunction = () => () => {
	const describeSearch = ({ searchSettings }, callback) => {
		const fault = checkSettings({ searchName, searchSettings, isRightByName });
		if (fault) {
			callback(fault);
			return;
		}
		callback('', { mappingMethod: 'semapv:SemanticSimilarityThresholdMatching' });
	};

	const findCandidates = (request, callback) => {
		const { searchSettings, elementStableIdList, sourceBlock, targetBlock, getVectorList } = request;
		const { minScore, k } = searchSettings;
		const taskList = new taskListPlus();

		taskList.push((args, next) => next(findModelFault({ sourceBlock, targetBlock }), args));

		const readVectorsTask = ({ resultName, nodeList }) => (args, next) => {
			readVectors({ nodeList, getVectorList }, (err, result) =>
				next(err, err ? args : { ...args, [resultName]: result.vectorByStableId }),
			);
		};
		taskList.push(
			readVectorsTask({
				resultName: 'vectorByElementId',
				nodeList: elementStableIdList.map((stableId) => sourceBlock.nodeByStableId.get(stableId)),
			}),
		);
		taskList.push(
			readVectorsTask({ resultName: 'vectorByCardId', nodeList: readCardLinks({ targetBlock }).cardList }),
		);

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			const { vectorByElementId, vectorByCardId } = args;
			const findFor = (stableId) =>
				findNearest({
					vector: vectorByElementId.get(stableId),
					vectorByStableId: vectorByCardId,
					limit: k,
					minScore,
				}).map((hit) => hit.stableId);
			callback('', {
				candidateListByStableId: Object.fromEntries(
					elementStableIdList.map((stableId) => [stableId, findFor(stableId)]),
				),
			});
		});
	};

	return { describeSearch, findCandidates };
};

module.exports = moduleFunction();
