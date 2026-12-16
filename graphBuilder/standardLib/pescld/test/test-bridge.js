'use strict';

const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const makeListedBridge = require('../../../pluginLib/bridge/makeListedBridge');
const makeBridge = require('../bridge');

const bridge = makeBridge({ pluginLib: { makeListedBridge } });

const makeBlock = (curieByStableId) => ({
	nodeByStableId: new Map(
		Object.entries(curieByStableId).map(([stableId, termCurie]) => [stableId, { stableId, propertyByName: { ...(termCurie && { termCurie }) } }]),
	),
});
const findLinks = ({ curieByStableId, targetStandardKey }) => {
	const answer = {};
	bridge.findStatedLinks(
		{ pairing: { targetStandardKey }, blockByStandardKey: { pescld: makeBlock(curieByStableId) } },
		(err, result) => Object.assign(answer, { err, result }),
	);
	return answer;
};

const curieByStableId = { root: '', one: 'ceds:P000001', two: 'ceterms:hasPart', three: 'pescNameCodes:Casual', four: 'pesc:nameCode', five: 'rdf:type' };
checkEqual('only the target’s own terms', findLinks({ curieByStableId, targetStandardKey: 'ctdl' }), {
	err: '',
	result: {
		statedLinkList: [{ subjectStableId: 'two', statedTarget: 'ceterms:hasPart', sourcePredicate: 'owl:sameAs', foundAt: 'termCurieChannel:two' }],
	},
});
checkEqual(
	'the other target',
	findLinks({ curieByStableId, targetStandardKey: 'ceds' }).result.statedLinkList.map(({ subjectStableId }) => subjectStableId),
	['one'],
);
checkIncludes(
	'a prefix without a rule',
	findLinks({ curieByStableId: { one: 'pescaline:x' }, targetStandardKey: 'ceds' }).err,
	'one: there is no rule for the prefix of pescaline:x',
);

finish();
