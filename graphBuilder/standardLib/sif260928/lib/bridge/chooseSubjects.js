'use strict';

// Chooses what to ask about: each Question once, or once for each domain of the objects it occurs in.
//
// SIF uses the same small structures in many objects, and their elements mean something a little
// different in each: a Name in a student is not a Name in a school. The link that the answer gives
// goes to every Field that the Question stands for, or to those of that domain.

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

// "This element corresponds to the global CEDS Id 000102". Who reads that needs no judgment.
const statedAnswer = /CEDS Id \d{6}/i;

// This block is the same in every object: who changed the record, and when.
const sameEverywhereBlockName = 'SIF_Metadata';

const chooseSubjects = ({ questionList, instanceEdgeList, nodeByStableId, domainByObjectName, isSplitByObjectDomain }) => {
	const edgeListByQuestion = Map.groupBy(instanceEdgeList, ({ fromStableId }) => fromStableId);

	const nameContext = ({ question, fieldStableId }) => {
		const isOneSubject = !isSplitByObjectDomain || question.propertyByName.sharedBlock === sameEverywhereBlockName;
		return isOneSubject ? null : domainByObjectName[nodeByStableId.get(fieldStableId).propertyByName.objectName];
	};

	const subjectList = questionList
		.filter(({ propertyByName: { description } }) => !statedAnswer.test(description))
		.flatMap((question) => {
			const { stableId } = question;
			const fieldIdList = (edgeListByQuestion.get(stableId) || []).map(({ toStableId }) => toStableId);
			const fieldIdListByContext = Map.groupBy(fieldIdList, (fieldStableId) => nameContext({ question, fieldStableId }));
			return [...fieldIdListByContext]
				.map(([contextName, instanceStableIdList]) => ({ stableId, contextName, instanceStableIdList }))
				.sort((left, right) => compareText(left.contextName, right.contextName));
		});

	// A new release can bring a new object.
	const unplaced = subjectList.find(({ contextName }) => contextName === undefined);
	if (unplaced) {
		const { objectName } = nodeByStableId.get(unplaced.instanceStableIdList[0]).propertyByName;
		return { err: `objectDomains.json has no domain for the object ${objectName}`, subjectList: [] };
	}
	return { err: '', subjectList };
};

module.exports = { chooseSubjects };
