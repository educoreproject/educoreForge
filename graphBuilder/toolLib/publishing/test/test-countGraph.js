'use strict';

// The graph count and the answer conflicts, on lines typed in here: the answers are worked out by hand.

const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { makeGraphCount } = require('../lib/countGraph');
const { makeAnswerConflictFinder } = require('../lib/findAnswerConflicts');

const textOf = (lineList) => Buffer.from(lineList.map((line) => JSON.stringify(line)).join('\n'));
const node = (stableId) => ({ kind: 'node', stableId, ref: { source: 'S', id: stableId }, labels: [], properties: {} });
const edge = (from, to, properties = {}) => ({ kind: 'edge', type: 'HAS', fromRef: { source: 'S', id: from }, toRef: { source: 'S', id: to }, properties });
const header = { kind: 'header', blockType: 'standardBase' };

// two blocks: a node named in both counts once; the same link twice counts once; a link with other
// properties is another link; a link to a node in neither block is dangling
const graphCount = makeGraphCount();
checkEqual('block one', graphCount.countBlock({ schemaBlockRefId: 'one', blockBuffer: textOf([header, node('a'), node('b'), edge('a', 'b', { w: 1 })]) }), '');
checkEqual(
	'block two',
	graphCount.countBlock({
		schemaBlockRefId: 'two',
		blockBuffer: textOf([header, node('b'), node('c'), edge('a', 'b', { w: 1 }), edge('a', 'b', { w: 2 }), edge('c', 'gone')]),
	}),
	'',
);
checkEqual('the count', graphCount.finish(), { nodeCount: 3, edgeCount: 2, danglingCount: 1, danglingExampleList: ['c -> gone'] });

// property order does not make another link
const orderCount = makeGraphCount();
orderCount.countBlock({ schemaBlockRefId: 'x', blockBuffer: textOf([header, node('a'), node('b'), edge('a', 'b', { p: 1, q: 2 }), { ...edge('a', 'b'), properties: { q: 2, p: 1 } }]) });
checkEqual('the same properties in another order', orderCount.finish().edgeCount, 1);

const badCount = makeGraphCount();
checkIncludes('a line of no known kind', badCount.countBlock({ schemaBlockRefId: 'bad', blockBuffer: textOf([header, { kind: 'thing' }]) }), 'block bad line 2: a line of kind "thing"');
checkIncludes('a line that is not JSON', badCount.countBlock({ schemaBlockRefId: 'bad', blockBuffer: Buffer.from('{"kind":"header"}\n{nope') }), 'block bad line 2');

// --------------------------------------------------
// ANSWER CONFLICTS

const answer = (subjectStableId, hubSegment, decisionBlockHash, schemaBlockRefId = 'r1') => ({ subjectStableId, hubSegment, decisionBlockHash, schemaBlockRefId });
const conflictFinder = makeAnswerConflictFinder();
conflictFinder.addAnswerRowList({ answerEdgeRowList: [answer('s1', 'CEDS', 'd1'), answer('s1', 'CEDS', 'd1'), answer('s1', 'CTDL', 'd2'), answer('s2', 'CEDS', 'd1')] });
conflictFinder.addAnswerRowList({ answerEdgeRowList: [answer('s2', 'CEDS', null, 'r2'), answer('s3', 'CEDS', null, 'r2')] });
checkEqual('one subject answered toward one hub by two sources', conflictFinder.finish(), {
	answerSlotCount: 4,
	conflictCount: 1,
	conflictExampleList: ['s2 toward hub CEDS: d1 and the block r2'],
});

finish();
