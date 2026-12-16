'use strict';

// Gives added blocks a position, and puts the whole list in an order in which no block comes before one it
// requires. Nothing moves that doesn't have to.

const { blockKindList, getBlockKind } = require('../../../frameworkLib/validators/lib/blockKinds');
const { firstMemberRuleList } = require('../../../frameworkLib/validators/manifest/manifest.specification.json');
const { findPlace } = require('./findPlace');

const formOf = ({ blockType }) => getBlockKind({ blockType }).subjectForm;
const standardKeyOf = (block) => findPlace(block).standardKey;
const requiredBy = ({ requiredSchemaBlockRefIdList }) => requiredSchemaBlockRefIdList || [];

// --------------------------------------------------
// WHERE AN ADDED BLOCK GOES: the index it will have

const afterLastBase = (memberList) => memberList.findLastIndex((oneMember) => formOf(oneMember) === 'base') + 1;

const findOwnBase = ({ memberList, layer }) => {
	const isRequired = (oneMember) => requiredBy(layer).includes(oneMember.schemaBlockRefId);
	const isSameStandard = (oneMember) => standardKeyOf(oneMember) === standardKeyOf(layer);
	const baseList = memberList.filter((oneMember) => formOf(oneMember) === 'base');
	return baseList.find(isRequired) || baseList.find(isSameStandard);
};

const afterItsBase = (memberList, layer) => {
	const ownBase = findOwnBase({ memberList, layer });
	let index = ownBase ? memberList.indexOf(ownBase) + 1 : afterLastBase(memberList);

	const isLayerOfSameStandard = (oneMember) =>
		oneMember && formOf(oneMember) === 'layer' && standardKeyOf(oneMember) === standardKeyOf(layer);
	while (isLayerOfSameStandard(memberList[index])) {
		index += 1;
	}
	return index;
};

const findIndexByForm = {
	base: afterLastBase,
	layer: afterItsBase,
	relationship: (memberList) => memberList.length,
};

// --------------------------------------------------
// THE LAST PASSES

const putFirstMembersFirst = (memberList) => {
	const isFirst = (oneMember) =>
		formOf(oneMember) === 'base' && firstMemberRuleList.some(({ standardKey }) => standardKey === standardKeyOf(oneMember));
	return [...memberList.filter(isFirst), ...memberList.filter((oneMember) => !isFirst(oneMember))];
};

const findLastRequiredIndex = ({ memberList, block }) => {
	const requiredRefIdList = requiredBy(block);
	return memberList.findLastIndex(({ schemaBlockRefId }) => requiredRefIdList.includes(schemaBlockRefId));
};

// The last misplaced block moves first, so that several that wait for the same one keep their order.
const putRequiredBlocksFirst = (memberList) => {
	const isTooEarly = (block, index) => findLastRequiredIndex({ memberList, block }) > index;
	const index = memberList.findLastIndex(isTooEarly);
	if (index === -1) {
		return memberList;
	}
	const block = memberList[index];
	const lastRequiredIndex = findLastRequiredIndex({ memberList, block });
	const movedList = [
		...memberList.slice(0, index),
		...memberList.slice(index + 1, lastRequiredIndex + 1),
		block,
		...memberList.slice(lastRequiredIndex + 1),
	];
	return putRequiredBlocksFirst(movedList);
};

// --------------------------------------------------
// SORT

const sortBlocks = ({ memberList, addedList }) => {
	const placedList = [...memberList];
	blockKindList.forEach(({ blockType, subjectForm }) => {
		addedList
			.filter((oneBlock) => oneBlock.blockType === blockType)
			.forEach((oneBlock) => placedList.splice(findIndexByForm[subjectForm](placedList, oneBlock), 0, oneBlock));
	});

	const sortedList = putRequiredBlocksFirst(putFirstMembersFirst(placedList));
	return sortedList.map((oneMember, position) => ({ ...oneMember, position }));
};

module.exports = { sortBlocks };
