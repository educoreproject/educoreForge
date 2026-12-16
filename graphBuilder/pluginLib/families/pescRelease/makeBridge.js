'use strict';

// The bridge of one PESC release. An element can be used in several parts of the document, and means
// something a little different in each, so it is asked about once for each part. The answer's link
// goes to each place in that part where the element is used.

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

const makeBridge = ({ pluginLib }) => ({ bridgeFacts, reachableIdList, sectionNameByPath }) => {
	const chooseSubjects = ({ sourceBlock }, callback) => {
		const reachableIds = new Set(reachableIdList);
		const { edgeList } = pluginLib.readLinks({ block: sourceBlock, edgeTypeList: ['HAS_INSTANCE'] });
		const placeList = edgeList
			.filter(({ fromStableId }) => reachableIds.has(fromStableId))
			.map(({ fromStableId, toStableId }) => {
				const { sectionPath } = sourceBlock.nodeByStableId.get(toStableId).propertyByName;
				return { stableId: fromStableId, instanceStableId: toStableId, sectionPath };
			});

		const unnamed = placeList.find(({ sectionPath }) => !sectionNameByPath[sectionPath]);
		if (unnamed) {
			const { instanceStableId, sectionPath } = unnamed;
			callback(`${instanceStableId}: the section file has no name for ${sectionPath}`);
			return;
		}

		const usedIds = new Set(placeList.map(({ stableId }) => stableId));
		const unused = reachableIdList.find((stableId) => !usedIds.has(stableId));
		if (unused) {
			callback(`${unused} is in the list of elements to ask about, but the document doesn't use it`);
			return;
		}

		const subjectByName = new Map();
		placeList.forEach(({ stableId, instanceStableId, sectionPath }) => {
			const contextName = sectionNameByPath[sectionPath];
			const subjectName = `${stableId}\n${contextName}`;
			const subject = subjectByName.get(subjectName) || { stableId, contextName, instanceStableIdList: [] };
			subject.instanceStableIdList.push(instanceStableId);
			subjectByName.set(subjectName, subject);
		});
		const subjectList = [...subjectByName.values()].sort(
			(left, right) =>
				compareText(left.stableId, right.stableId) || compareText(left.contextName, right.contextName),
		);
		callback('', { subjectList });
	};

	return pluginLib.makeListedBridge({
		bridgeFacts,
		subjectIdListByFileName: {},
		computeFieldByName: { documentSection: ({ contextName }) => contextName },
		changes: { chooseSubjects },
	});
};

module.exports = makeBridge;
