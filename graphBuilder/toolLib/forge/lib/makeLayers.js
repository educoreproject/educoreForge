'use strict';

const makeMakeLayer = require('./makeLayer');
const { runAtMost } = require('../../../frameworkLib/runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// The base block as a layer's plugin reads it.
const indexBaseBlock = ({ nodeByStableId, edgeList }) => {
	const nodeListByRole = new Map();
	nodeByStableId.forEach((node) => {
		const nodeList = nodeListByRole.get(node.role) || [];
		nodeList.push(node);
		nodeListByRole.set(node.role, nodeList);
	});
	const toStableIdListByStart = new Map();
	const startOf = ({ edgeType, fromStableId }) => `${edgeType} ${fromStableId}`;
	edgeList.forEach((edge) => {
		const toStableIdList = toStableIdListByStart.get(startOf(edge)) || [];
		toStableIdList.push(edge.toStableId);
		toStableIdListByStart.set(startOf(edge), toStableIdList);
	});
	return {
		nodeByStableId,
		nodeListOfRole: ({ role }) => nodeListByRole.get(role) || [],
		targetStableIdListOf: (start) => toStableIdListByStart.get(startOf(start)) || [],
	};
};

// Makes the blocks of every layer the standard has.
const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin }) => {
		const makeLayer = makeMakeLayer({ callPlugin });

		return ({ standardKey, standardFacts, snapshotPath, rootStableId, baseBlock }, callback) => {
			callPlugin({ pluginKind: 'forge', pluginName: standardKey, methodName: 'listLayers', request: {} }, (listError, listed) => {
				if (listError || listed.layerList.length === 0) {
					callback(listError && `${moduleName}: ${listError}`, { layerBlockList: [] });
					return;
				}
				const baseIndex = indexBaseBlock(baseBlock);
				const worker = (layer, done) => makeLayer({ standardFacts, snapshotPath, rootStableId, baseBlock, baseIndex, layer }, done);
				runAtMost({ limit: 1, itemList: listed.layerList, worker }, (err, madeList) => {
					if (err) {
						callback(`${moduleName}: ${err}`);
						return;
					}
					callback('', {
						layerBlockList: madeList.map(({ layerBlock }) => layerBlock),
						warningList: madeList.flatMap(({ warningList }) => warningList),
					});
				});
			});
		};
	};

module.exports = moduleFunction({ moduleName });
