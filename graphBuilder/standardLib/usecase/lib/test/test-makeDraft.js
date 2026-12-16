'use strict';

const { makeDraft } = require('../graph/makeDraft');
const { checkEqual, finish } = require('../../../../test/testKit');

const draft = makeDraft();
draft.addNode({ stableId: 'box', role: 'DmeActor', carriedProperties: { size: 'big' }, place: 'first' });
draft.addNode({ stableId: 'box', role: 'DmeActor', name: 'Box', searchParts: { shortName: 'B' }, place: 'second' });
draft.addEdge({ edgeType: 'HAS', fromStableId: 'root', toStableId: 'box', edgeProperties: { listPosition: 0 }, place: 'first' });
draft.addEdge({ edgeType: 'HAS', fromStableId: 'root', toStableId: 'box', edgeProperties: { listPosition: 0 }, place: 'second' });
draft.addEdge({ edgeType: 'HAS', fromStableId: 'root', toStableId: 'box', edgeProperties: { listPosition: 1 }, place: 'third' });

checkEqual('two parts make one node, and the same edge is there once', draft.finish(), {
	nodeList: [
		{
			stableId: 'box',
			role: 'DmeActor',
			name: 'Box',
			searchParts: { shortName: 'B' },
			carriedProperties: { size: 'big' },
			place: 'first',
		},
	],
	edgeList: [
		{ edgeType: 'HAS', fromStableId: 'root', toStableId: 'box', edgeProperties: { listPosition: 0 }, place: 'first' },
		{ edgeType: 'HAS', fromStableId: 'root', toStableId: 'box', edgeProperties: { listPosition: 1 }, place: 'third' },
	],
	faultList: [],
});

draft.addNode({ stableId: 'box', role: 'DmeActor', name: 'Crate', carriedProperties: { size: 'small' }, place: 'fourth' });
checkEqual('two that contradict each other', draft.finish().faultList, [
	'fourth: the name of box is "Crate", but first says "Box"',
	'fourth: the size of box is "small", but first says "big"',
]);

finish();
