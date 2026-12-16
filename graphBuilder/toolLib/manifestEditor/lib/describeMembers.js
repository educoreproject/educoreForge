'use strict';

// The sentence that a manifest has for each block, and the recipe that first put the block in one. Replay
// reads meaning from the sentence, so its wording is fixed.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { getBlockKind } = require('../../../frameworkLib/validators/lib/blockKinds');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// THE WORDING

const endingBySubjectForm = {
	base: ({ recipeName }) => `, forged by recipe '${recipeName}'`,
	layer: ({ header, recipeName }) =>
		` (layer '${header.layerKey}' version ${header.layerVersion} of ${header.standardKey}), forged by recipe '${recipeName}'`,
	relationship: ({ bridgeName, recipeName }) => `, bridged by bridge '${bridgeName}' from recipe '${recipeName}'`,
};

const writeSentence = ({ blockType, subject, header, bridgeName, recipeName }) => {
	const { subjectForm } = getBlockKind({ blockType });
	return `${blockType} schema block for ${subject}${endingBySubjectForm[subjectForm]({ header, bridgeName, recipeName })}`;
};

// --------------------------------------------------
// THE BRIDGE'S NAME: in the saved decisions' header. A block without decisions names its source instead

// the decisions can be 500 MB, and their header comes first
const headerByteCount = 20000;

const findBridgeName = ({ stores, block }, callback) => {
	const [firstEdge] = block.edgeList;
	if (!firstEdge) {
		callback(`${moduleName}: ${block.subject} has no edges, so the name of its bridge can't be found`);
		return;
	}
	const { decisionBlockHash, provenanceSource } = firstEdge.propertyByName;
	if (!decisionBlockHash) {
		callback('', provenanceSource);
		return;
	}
	stores.getDecisions({ decisionBlockHash }, (err, decisions) => {
		if (err) {
			callback(err);
			return;
		}
		const headerText = decisions.decisionBuffer.toString('utf8', 0, headerByteCount);
		const found = headerText.match(/"bridgeName":"([^"]+)"/);
		callback(found ? '' : `${moduleName}: the decisions ${decisionBlockHash} don't name their bridge`, found && found[1]);
	});
};

// A block that no manifest has had yet
const describeFromBlock = ({ stores, schemaBlockRefId, recipeName }, callback) => {
	stores.blockShelf.openBlock({ schemaBlockRefId }, (err, block) => {
		if (err) {
			callback(err);
			return;
		}
		const { blockType, subject, header } = block;
		if (getBlockKind({ blockType }).subjectForm !== 'relationship') {
			callback('', writeSentence({ blockType, subject, header, recipeName }));
			return;
		}
		findBridgeName({ stores, block }, (nameErr, bridgeName) => {
			callback(nameErr, nameErr ? undefined : writeSentence({ blockType, subject, bridgeName, recipeName }));
		});
	});
};

// --------------------------------------------------
// ALL THE MEMBERS
// One that has a sentence keeps it. For the others: what this run says, what the oldest manifest that has
// the block says, or what the block says.

const describeMembers = ({ stores, memberList, memberDescriptionByRefId, recipeName }, callback) => {
	const withoutSentenceList = memberList.filter(({ description }) => !description);
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const sentenceByRefId = new Map();
		withoutSentenceList
			.filter(({ schemaBlockRefId }) => memberDescriptionByRefId[schemaBlockRefId])
			.forEach(({ schemaBlockRefId }) => {
				const description = memberDescriptionByRefId[schemaBlockRefId];
				sentenceByRefId.set(schemaBlockRefId, { description, producedByRecipeName: recipeName });
			});
		next('', { ...args, sentenceByRefId });
	});

	taskList.push((args, next) => {
		const { sentenceByRefId } = args;
		const schemaBlockRefIdList = withoutSentenceList
			.map(({ schemaBlockRefId }) => schemaBlockRefId)
			.filter((schemaBlockRefId) => !sentenceByRefId.has(schemaBlockRefId));

		stores.findFirstMembers({ schemaBlockRefIdList }, (err, firstMemberList) => {
			if (err) {
				next(`${moduleName}: ${err}`);
				return;
			}
			firstMemberList.forEach(({ schemaBlockRefId, ...sentence }) => sentenceByRefId.set(schemaBlockRefId, sentence));
			next('', args);
		});
	});

	withoutSentenceList.forEach(({ schemaBlockRefId }) => {
		taskList.push((args, next) => {
			const { sentenceByRefId } = args;
			if (sentenceByRefId.has(schemaBlockRefId)) {
				next('', args);
				return;
			}
			describeFromBlock({ stores, schemaBlockRefId, recipeName }, (err, description) => {
				if (err) {
					next(`${moduleName}: ${err}`);
					return;
				}
				sentenceByRefId.set(schemaBlockRefId, { description, producedByRecipeName: recipeName });
				next('', args);
			});
		});
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', memberList.map((oneMember) => ({ ...oneMember, ...args.sentenceByRefId.get(oneMember.schemaBlockRefId) })));
	});
};

module.exports = { describeMembers, writeSentence };
