'use strict';

// An element used in two parts of a document typed by hand is asked about twice.

const readLinks = require('../../../bridge/readLinks');
const makeListedBridge = require('../../../bridge/makeListedBridge');
const makeBridge = require('../makeBridge');
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');

const place = (stableId, sectionPath) => [stableId, { stableId, propertyByName: { sectionPath } }];
const link = (fromStableId, toStableId) => ({ edgeType: 'HAS_INSTANCE', fromStableId, toStableId, edgeProperties: {} });
const sourceBlock = {
	nodeByStableId: new Map([place('at/1', 'Doc/A'), place('at/2', 'Doc/B'), place('at/3', 'Doc/A'), place('at/4', 'Doc/A')]),
	edgeList: [link('name', 'at/1'), link('name', 'at/2'), link('name', 'at/3'), link('code', 'at/4')],
};

const choose = ({ sectionNameByPath }) => {
	let chosen;
	const bridge = makeBridge({ pluginLib: { readLinks, makeListedBridge } })({ bridgeFacts: { pairingList: [] }, sectionNameByPath });
	bridge.chooseSubjects({ sourceBlock }, (err, result) => {
		chosen = { err, ...result };
	});
	return chosen;
};

checkEqual('one question for each part, with its places', choose({ sectionNameByPath: { 'Doc/A': 'Doc / A', 'Doc/B': 'Doc / B' } }), {
	err: '',
	subjectList: [
		{ stableId: 'code', contextName: 'Doc / A', instanceStableIdList: ['at/4'] },
		{ stableId: 'name', contextName: 'Doc / A', instanceStableIdList: ['at/1', 'at/3'] },
		{ stableId: 'name', contextName: 'Doc / B', instanceStableIdList: ['at/2'] },
	],
});
checkIncludes('a part without a name', choose({ sectionNameByPath: { 'Doc/A': 'Doc / A' } }).err, 'no name for Doc/B');

finish();
