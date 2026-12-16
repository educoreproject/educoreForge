'use strict';

const { checkEqual, finish } = require('../../../test/testKit');
const makeListedBridge = require('../../../pluginLib/bridge/makeListedBridge');
const readNodes = require('../../../pluginLib/bridge/readNodes');
const makeBridge = require('../bridge');

const makeNode = ([stableId, role]) => [stableId, { stableId, role, labels: [], propertyByName: {} }];
const block = {
	nodeByStableId: new Map([['scd2022:root', 'DmeStandardRoot'], ['scd2022:One/name', 'DmeProperty'], ['scd2022:One', 'DmeClass']].map(makeNode)),
};

makeBridge({ pluginLib: { makeListedBridge, readNodes } }).findStatedLinks({ blockByStandardKey: { scd2022: block } }, (err, result) => {
	checkEqual('each row but the root, to the same row of the draft', result?.statedLinkList, [
		{ subjectStableId: 'scd2022:One', statedTarget: 'scd:One', sourcePredicate: 'edc:revisedAs', foundAt: 'editionRowChannel:0' },
		{ subjectStableId: 'scd2022:One/name', statedTarget: 'scd:One/name', sourcePredicate: 'edc:revisedAs', foundAt: 'editionRowChannel:0' },
	]);
	finish(err);
});
