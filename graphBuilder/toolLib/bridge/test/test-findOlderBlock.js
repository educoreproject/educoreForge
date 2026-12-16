'use strict';

// Which earlier block is kept, when this run's links are the same.

const { checkEqual, finish } = require('../../../test/testKit');
const { makeBaseBlock, makeRelationshipBlock } = require('../../../frameworkLib/validators/test/madeUpThings');
const { writeBlockText } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const { findOlderBlock } = require('../lib/findOlderBlock');

const firstBase = makeBaseBlock({ standardKey: 'ant' });
const secondBase = makeBaseBlock({ standardKey: 'bee' });
const makeBlock = (decisionBlockHash) => makeRelationshipBlock({ firstBase, secondBase, decisionBlockHash });

// Two blocks with the same link. Only the decision they name differs.
const oldest = makeBlock('a'.repeat(64));
const newer = makeBlock('b'.repeat(64));

// An older block that has no links can't be this run's.
const withoutLinks = writeBlockText({
	header: oldest.header,
	nodeList: [],
	edgeList: [],
	requiredSchemaBlockRefIdList: oldest.requiredSchemaBlockRefIdList,
}).block;
const storedList = [withoutLinks, oldest, newer];

const stores = {
	findRelationshipBlocks: (request, callback) => callback('', storedList),
	getBlock: ({ schemaBlockRefId }, callback) =>
		callback('', storedList.find((block) => block.schemaBlockRefId === schemaBlockRefId)),
};

const find = ({ preferredBlockRefIdList = [], writeBlockWith }) => {
	let foundId;
	findOlderBlock(
		{ stores, blockDescription: {}, preferredBlockRefIdList, writeBlockWith },
		(err, { olderBlock }) => {
			foundId = olderBlock && olderBlock.schemaBlockRefId;
		},
	);
	return foundId;
};
const sameLinks = ({ decisionBlockHash }) => ({ error: '', block: makeBlock(decisionBlockHash) });
const otherLinks = () => ({ error: '', block: makeBlock('c'.repeat(64)) });

checkEqual('none preferred: the oldest with links', find({ writeBlockWith: sameLinks }), oldest.schemaBlockRefId);
checkEqual(
	'the preferred one',
	find({ writeBlockWith: sameLinks, preferredBlockRefIdList: [newer.schemaBlockRefId] }),
	newer.schemaBlockRefId,
);
checkEqual('other links: none', find({ writeBlockWith: otherLinks }), null);

finish();
