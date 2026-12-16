'use strict';

const path = require('path');

const completeForge = require('../completeForge');
const completeBridge = require('../completeBridge');
const completePromotion = require('../completePromotion');
const { checkEqual, finish } = require('../../../test/testKit');

const methodNamesOf = (pluginKind) =>
	require(
		path.join(__dirname, `../../../frameworkLib/pluginCaller/methodSpecifications/${pluginKind}.json`),
	).methodList.map(({ methodName }) => methodName);

const missingFrom = ({ plugin, pluginKind }) =>
	methodNamesOf(pluginKind).filter((methodName) => typeof plugin[methodName] !== 'function');

const answerOf = (method, request) => {
	let answer;
	method(request, (err, result) => {
		answer = { err, result };
	});
	return answer;
};

const write = () => {};
const neededOfForge = { readSource: write, describeSource: write, describeRoot: write, buildGraph: write };

// --------------------------------------------------
// FORGE

const forge = completeForge({ standardFacts: { standardKey: 'madeUp' }, ...neededOfForge });
checkEqual('four methods and the facts make eight', missingFrom({ plugin: forge, pluginKind: 'forge' }), []);
checkEqual('the facts', answerOf(forge.describeStandard, {}), { err: '', result: { standardKey: 'madeUp' } });
checkEqual('no hub', answerOf(forge.describeHub, {}), { err: '', result: { hubFacts: null } });

const { buildGraph, ...withoutBuildGraph } = neededOfForge;
checkEqual(
	'what cannot be empty stays missing',
	missingFrom({ plugin: completeForge(withoutBuildGraph), pluginKind: 'forge' }),
	['describeStandard', 'buildGraph'],
);
checkEqual(
	'a method the plugin wrote is kept',
	completeForge({ ...neededOfForge, describeHub: write }).describeHub === write,
	true,
);

// --------------------------------------------------
// BRIDGE AND PROMOTION

const bridge = completeBridge({});
checkEqual('a bridge with nothing to say', missingFrom({ plugin: bridge, pluginKind: 'bridge' }), []);
checkEqual(
	'a named element is the node with that stableId',
	answerOf(bridge.resolveStatedTarget, {
		statedTargetList: ['there', 'elsewhere'],
		block: { nodeByStableId: new Map([['there', {}]]) },
	}),
	{ err: '', result: { targetStableIdList: ['there', null] } },
);
checkEqual('a pairing without the method it needs', answerOf(bridge.findStatedLinks, {}), {
	err: "the plugin has a pairing that needs findStatedLinks, and doesn't have it",
	result: undefined,
});
checkEqual(
	'a promotion plugin needs its two readers',
	missingFrom({ plugin: completePromotion({ comparisonFacts: {} }), pluginKind: 'promotion' }),
	['readSourceStatements', 'readGraphStatements'],
);

finish();
