'use strict';

const { checkEqual, finish } = require('../../../../test/testKit');
const { valueInMemory, valueInBlock, propertiesInMemory, propertiesInBlock } = require('../propertyValue');

// sourceFiles is on the graph contract's list of properties that are always lists; name isn't.
const sampleList = [
	{ what: 'a list of one', propertyName: 'name', inBlock: ['a'], inMemory: 'a' },
	{ what: 'an empty list', propertyName: 'name', inBlock: [], inMemory: [] },
	{ what: 'a list of two', propertyName: 'name', inBlock: ['a', 'b'], inMemory: ['a', 'b'] },
	{ what: 'a list of one that is always a list', propertyName: 'sourceFiles', inBlock: ['a'], inMemory: ['a'] },
	{ what: 'false', propertyName: 'isRequired', inBlock: [false], inMemory: false },
	{ what: 'zero', propertyName: 'depth', inBlock: [0], inMemory: 0 },
];

sampleList.forEach(({ what, propertyName, inBlock, inMemory }) => {
	checkEqual(`${what}, read`, valueInMemory({ propertyName, valueList: inBlock }), inMemory);
	checkEqual(`${what}, written`, valueInBlock({ value: inMemory }), inBlock);
});

checkEqual('properties read', propertiesInMemory({ valueListByName: { name: ['a'], sourceFiles: ['b'] } }), {
	name: 'a',
	sourceFiles: ['b'],
});
checkEqual(
	'names are sorted when written',
	JSON.stringify(propertiesInBlock({ propertyByName: { b: 1, a: ['x', 'y'], B: true } })),
	'{"B":[true],"a":["x","y"],"b":[1]}',
);

finish();
