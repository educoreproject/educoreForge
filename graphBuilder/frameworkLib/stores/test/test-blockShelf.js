'use strict';

const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const makeBlockShelf = require('../lib/blockShelf');
const { makeBaseBlock } = require('../../validators/test/madeUpThings');

const blockByName = Object.fromEntries(['a', 'b', 'c', 'd'].map((name) => [name, makeBaseBlock({ standardKey: name })]));
const nameByRefId = Object.fromEntries(Object.entries(blockByName).map(([name, block]) => [block.schemaBlockRefId, name]));

const readList = [];
const { openBlock, putBlock, emptyShelf } = makeBlockShelf({
	getBlock: ({ schemaBlockRefId }, callback) => {
		const block = blockByName[nameByRefId[schemaBlockRefId]];
		if (!block) {
			callback('not there');
			return;
		}
		readList.push(nameByRefId[schemaBlockRefId]);
		callback('', block);
	},
});

const openByName = (name) => {
	let openedBlock;
	openBlock({ schemaBlockRefId: blockByName[name].schemaBlockRefId }, (err, block) => {
		openedBlock = block;
	});
	return openedBlock;
};

const firstTime = openByName('a');
checkEqual('the same object the second time', openByName('a') === firstTime, true);
checkEqual('read once', readList, ['a']);
checkEqual('the shape', firstTime.nodeByStableId.get('a:root').propertyByName, { description: 'the root', name: 'root' });

['b', 'c', 'a', 'd'].forEach(openByName);
checkEqual('each read once', readList, ['a', 'b', 'c', 'd']);
['a', 'c', 'd'].forEach(openByName);
checkEqual('a, c and d are still there', readList, ['a', 'b', 'c', 'd']);
openByName('b');
checkEqual('b was gone', readList, ['a', 'b', 'c', 'd', 'b']);

emptyShelf();
putBlock({ block: blockByName.a });
checkEqual('a block put there is not read', [openByName('a').subject, readList.length], ['a@1_base', 5]);
checkEqual('and has no bytes', 'blockBuffer' in openByName('a'), false);

// --------------------------------------------------
// A BLOCK THAT CAN'T BE READ
// Its text fits its ID: it was saved so, perhaps in an older form.

const openText = (blockText) => {
	const blockRow = { blockType: 'standardBase', subject: 'old@1_base', blockBuffer: Buffer.from(blockText) };
	const shelf = makeBlockShelf({ getBlock: (request, callback) => callback('', blockRow) });
	let openingErr;
	shelf.openBlock({ schemaBlockRefId: 'b1' }, (err) => {
		openingErr = err;
	});
	return openingErr;
};
const rightText = blockByName.a.blockBuffer.toString();

checkIncludes('not JSON: the block is named', openText('nonsense\n'), 'opening block b1: old@1_base: linesAreInOrder');
checkIncludes('an older header', openText(rightText.replace('"embeddingRefGrammar":2,', '')), 'embeddingRefGrammar is missing');

openBlock({ schemaBlockRefId: 'x' }, (err) => checkEqual('an error comes through', err, 'not there'));

finish();
