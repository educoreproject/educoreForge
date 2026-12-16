'use strict';

const { checkEqual, finish } = require('../../../test/testKit');
const makeBlockShelf = require('../lib/blockShelf');
const { makeBaseBlock } = require('./makeTestStores');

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
checkEqual('the shape', firstTime.nodeByStableId.get('a:root').propertyByName, { name: 'a' });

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

openBlock({ schemaBlockRefId: 'x' }, (err) => checkEqual('an error comes through', err, 'not there'));

finish();
