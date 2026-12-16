'use strict';

// SIF's links to CEDS and to CTDL. SIF's own column of CEDS IDs is hidden from the judge: it is
// what the answers can be checked against.

const bridgeFacts = require('./bridgeFacts.json');
const { domainByObjectName } = require('./bridgeData/objectDomains.json');
const { chooseSubjects } = require('./lib/bridge/chooseSubjects');

const moduleFunction =
	() =>
	({ pluginLib }) => {
		const chooseQuestions = ({ pairing, sourceBlock }, callback) => {
			const { subjectLabel, isSplitByObjectDomain } = bridgeFacts.pairingList.find(
				({ pairingName }) => pairingName === pairing.pairingName,
			);
			const { err, subjectList } = chooseSubjects({
				questionList: pluginLib.readNodes({ block: sourceBlock, label: subjectLabel }).nodeList,
				instanceEdgeList: pluginLib.readLinks({ block: sourceBlock, edgeTypeList: ['HAS_INSTANCE'] }).edgeList,
				nodeByStableId: sourceBlock.nodeByStableId,
				domainByObjectName,
				isSplitByObjectDomain,
			});
			callback(err, { subjectList });
		};

		return pluginLib.makeListedBridge({
			bridgeFacts,
			subjectIdListByFileName: {},
			computeFieldByName: { objectDomain: ({ contextName }) => contextName },
			changes: { chooseSubjects: chooseQuestions },
		});
	};

module.exports = moduleFunction();
