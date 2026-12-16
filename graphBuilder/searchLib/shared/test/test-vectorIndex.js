'use strict';

const { findNearest, cosineOf, readVectors, findModelFault } = require('../vectorIndex');
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');

const numbersById = {
	same: [2, 0, 0],
	tieB: [1, 1, 0],
	tieA: [1, 0, 1],
	square: [0, 5, 0],
	against: [-1, 0, 0],
};
const getVectorList = ({ vectorIdList }, callback) =>
	callback(
		'',
		vectorIdList.map((vectorId) => ({
			vectorId,
			vectorBuffer: Buffer.from(Float32Array.from(numbersById[vectorId]).buffer),
		})),
	);
const nodeList = Object.keys(numbersById).map((name) => ({ stableId: name, embeddingRef: name }));

readVectors({ nodeList, getVectorList }, (err, { vectorByStableId }) => {
	const vector = vectorByStableId.get('same');
	const idsOf = (settings) =>
		findNearest({ vector, vectorByStableId, ...settings }).map(({ stableId }) => stableId);

	checkEqual('the order, with a tie settled by ID', idsOf({ limit: 5, minScore: -1 }), [
		'same',
		'tieA',
		'tieB',
		'square',
		'against',
	]);
	checkEqual('no more than the limit', idsOf({ limit: 2, minScore: -1 }), ['same', 'tieA']);
	checkEqual('none below the floor', idsOf({ limit: 5, minScore: 0.5 }), ['same', 'tieA', 'tieB']);
	// Five vectors are a group of four and one left over. Each must have the score of its own pair.
	const uneven = { numberList: Float32Array.from([0.1, 0.7, -0.3]), length: Math.sqrt(0.59) };
	checkEqual(
		'the scores are those of cosineOf, to the last bit',
		findNearest({ vector: uneven, vectorByStableId, limit: 5, minScore: -1 }).map(({ stableId, score }) => [
			stableId,
			score === cosineOf(uneven, vectorByStableId.get(stableId)),
		]),
		[['square', true], ['tieB', true], ['same', true], ['against', true], ['tieA', true]],
	);
	const halfRight = cosineOf(vector, vectorByStableId.get('tieB'));
	checkTrue('the cosine of 45 degrees', Math.abs(halfRight - 0.70710678118) < 1e-9);
});

readVectors({ nodeList: [{ stableId: 'bare' }], getVectorList }, (err) =>
	checkIncludes('a node without a vector', err, 'bare has no vector'),
);

const blockOf = (subject, embeddingModelVersion) => ({ subject, header: { embeddingModelVersion } });
checkEqual('one model', findModelFault({ sourceBlock: blockOf('a', 'm'), targetBlock: blockOf('b', 'm') }), '');
checkIncludes(
	'two models',
	findModelFault({ sourceBlock: blockOf('a', 'm'), targetBlock: blockOf('b', 'n') }),
	'b of n',
);

finish();
