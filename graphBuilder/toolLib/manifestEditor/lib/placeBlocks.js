'use strict';

// Puts new blocks in a starting list, each where the block was that it replaces. What replaces nothing is
// in addedList, for sortBlocks to find a position for. A block here is a row:
// { schemaBlockRefId, blockType, subject, requiredSchemaBlockRefIdList }, and whatever else the caller has.

const { findPlace } = require('./findPlace');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const listIds = (blockList) => blockList.map(({ schemaBlockRefId, subject }) => `${schemaBlockRefId} (${subject})`).join(', ');

// gives { problem }, or { replaced }, which is undefined when there is nothing to replace
const chooseReplaced = ({ newBlock, samePlaceList }) => {
	if (samePlaceList.length < 2) {
		return { replaced: samePlaceList[0] };
	}
	const sameSubjectList = samePlaceList.filter(({ subject }) => subject === newBlock.subject);
	if (sameSubjectList.length === 1) {
		return { replaced: sameSubjectList[0] };
	}
	const choices = listIds(samePlaceList);
	return {
		problem: `${moduleName}: ${listIds([newBlock])} could replace any of ${choices}. Make the manifest from a list of blocks instead`,
	};
};

// gives { problem } or { memberList, addedList, replacedList }
const placeBlocks = ({ startingMemberList, newBlockList, additive }) => {
	const placeByRefId = new Map();
	for (const oneBlock of [...startingMemberList, ...newBlockList]) {
		const { problem, place } = findPlace(oneBlock);
		if (problem) {
			return { problem: `${moduleName}: block ${oneBlock.schemaBlockRefId}: ${problem}` };
		}
		placeByRefId.set(oneBlock.schemaBlockRefId, place);
	}

	const listedRefIds = new Set(newBlockList.map(({ schemaBlockRefId }) => schemaBlockRefId));
	const memberList = [...startingMemberList];
	const addedList = [];
	const replacedList = [];
	const seenRefIds = new Set(startingMemberList.map(({ schemaBlockRefId }) => schemaBlockRefId));

	for (const newBlock of newBlockList) {
		const { schemaBlockRefId } = newBlock;
		if (seenRefIds.has(schemaBlockRefId)) {
			continue;
		}
		seenRefIds.add(schemaBlockRefId);

		// a block that the person listed too is one to keep, and so is the one that just took a place
		const samePlaceList = additive
			? []
			: memberList.filter(
					(oneMember) =>
						!listedRefIds.has(oneMember.schemaBlockRefId) &&
						placeByRefId.get(oneMember.schemaBlockRefId) === placeByRefId.get(schemaBlockRefId),
				);
		const { problem, replaced } = chooseReplaced({ newBlock, samePlaceList });
		if (problem) {
			return { problem };
		}
		if (!replaced) {
			addedList.push(newBlock);
			continue;
		}
		memberList[memberList.indexOf(replaced)] = newBlock;
		replacedList.push({ oldSchemaBlockRefId: replaced.schemaBlockRefId, newSchemaBlockRefId: schemaBlockRefId });
	}

	return { memberList, addedList, replacedList };
};

module.exports = { placeBlocks };
