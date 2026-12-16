'use strict';

const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');
const makeBuildNodes = require('../lib/buildNodes');
const { makeGraphKit } = require('../lib/graphKit');
const { makeRoot } = require('../lib/makeRoot');

const standardFacts = {
	standardKey: 'sample',
	standardSource: 'Sample',
	standardDisplayName: 'A Sample',
	standardUsageTips: null,
	stableUriPropertyName: 'sampleId',
	stableIdPattern: { pattern: '^s:[a-z]+$', trimmed: true },
	rootStableIdFrom: 'declared',
	rootStableId: 's:root',
	rootLabel: 'SampleRoot',
	nonEmbeddableRoleList: ['DmeInstance'],
};
const versionFacts = { version: '1', sourceFiles: ['a.txt'] };
const rootNode = makeRoot({ standardFacts, versionFacts, describedRoot: {} });
const newKit = () => makeGraphKit({ standardFacts, rootNode });

const goodNode = {
	role: 'DmeClass',
	perStandardLabel: 'SampleThing',
	stableId: 's:person',
	name: 'Person',
	structural: { parentId: 's:root', path: 'Person' },
};

// --------------------------------------------------
// THE ROOT

checkEqual('root labels', rootNode.labels, ['DmeStandardRoot', 'ForgedNode', 'SampleRoot', 'StandardBase']);
checkEqual('root search text', rootNode.propertyByName.searchText, 'A Sample | Sample');
checkEqual('sourceFiles stays a list of one', rootNode.propertyByName.sourceFiles, ['a.txt']);
checkTrue('a null fact is left out', !('standardUsageTips' in rootNode.propertyByName));

// --------------------------------------------------
// WHAT IT MAKES

const kit = newKit();
kit.graphKit.makeNode({ ...goodNode, carriedProperties: { note: '', aliases: ['one'] } });
kit.graphKit.makeNode({ ...goodNode, role: 'DmeOptionSet', stableId: 's:colors', name: 'colors', structural: { parentId: 's:root', path: 'colors', owningName: 'Person' } });
kit.graphKit.addOptionValue({
	optionSetStableId: 's:colors',
	optionValueStableId: 's:red',
	perStandardLabel: 'SampleValue',
	name: ' red ',
	path: 'colors.red',
	owningName: 'colors',
});
kit.graphKit.makeNode({ ...goodNode, role: 'DmeInstance', stableId: 's:thing' });
const made = kit.finishGraph();
const nodeNamed = (stableId) => made.nodeList.find((node) => node.stableId === stableId);

checkEqual('no faults', made.faultList, []);
checkEqual('a class', nodeNamed('s:person'), {
	stableId: 's:person',
	sourceName: 'Sample',
	role: 'DmeClass',
	labels: ['DmeClass', 'ForgedNode', 'SampleThing', 'StandardBase'],
	propertyByName: {
		name: 'Person',
		searchText: 'Sample | Sample | Person',
		parentId: 's:root',
		path: 'Person',
		note: '',
		aliases: 'one',
		sampleId: 's:person',
	},
});
checkEqual('an option set says its owner', nodeNamed('s:colors').propertyByName.searchText, 'Person | colors');
checkEqual('an option value says its owner twice', nodeNamed('s:red').propertyByName.searchText, 'Sample | colors | colors | red');
checkTrue('a role without search text', !('searchText' in nodeNamed('s:thing').propertyByName));
checkEqual('the value has its edge', made.edgeList, [
	{
		edgeType: 'HAS_VALUE',
		fromStableId: 's:colors',
		toStableId: 's:red',
		fromSourceName: 'Sample',
		toSourceName: 'Sample',
		propertyByName: { provenanceTier: 'structural' },
	},
]);

// --------------------------------------------------
// WHAT IT REFUSES

const faultOfNode = (change) => {
	const { graphKit, finishGraph } = newKit();
	graphKit.makeNode({ ...goodNode, origin: 'line 7', ...change });
	return finishGraph().faultList.join('; ');
};
checkIncludes('where', faultOfNode({ name: '' }), 'from line 7');
checkIncludes('unknown role', faultOfNode({ role: 'DmeThing' }), "role DmeThing isn't");
checkIncludes('no label', faultOfNode({ perStandardLabel: undefined }), 'no perStandardLabel');
checkIncludes('wrong ID', faultOfNode({ stableId: 's:Person' }), "doesn't match stableIdPattern");
checkIncludes('ID used before', faultOfNode({ stableId: 's:root' }), 'used before');
checkIncludes('no path', faultOfNode({ structural: { parentId: 's:root' } }), 'no parentId or no path');
checkIncludes('empty name', faultOfNode({ name: '' }), 'its name is empty');
checkIncludes('empty description', faultOfNode({ description: '' }), 'its description is empty');
checkEqual('a description of two texts', faultOfNode({ description: ['One.', 'Two.'] }), '');
checkIncludes('one of its texts is empty', faultOfNode({ description: ['One.', ''] }), 'its description is empty');
checkIncludes('owned name', faultOfNode({ carriedProperties: { sampleId: 'x' } }), 'sampleId has a name the tool owns');
checkIncludes('a name that is a number', faultOfNode({ name: 7 }), "isn't text");
[null, ['a', null], ['a', 1], [['a']], NaN, { a: 1 }].forEach((note) => {
	checkIncludes(`a property ${JSON.stringify(note)}`, faultOfNode({ carriedProperties: { note } }), "its property note isn't a text");
});
checkEqual('what a property may be', faultOfNode({ carriedProperties: { a: 1, b: false, c: [], d: ['x', 'y'], e: undefined } }), '');
checkIncludes('nothing to say', faultOfNode({ searchTextElement: { name: ' ' } }), 'nothing to make its search text of');

const faultOfEdge = (edge) => {
	const { graphKit, finishGraph } = newKit();
	graphKit.makeNode(goodNode);
	graphKit.addEdge({ edgeType: 'HAS_CLASS', fromStableId: 's:root', toStableId: 's:person', ...edge });
	const { faultList, looseEndList } = finishGraph();
	return [...faultList, ...looseEndList].join('; ');
};
checkEqual('a good edge', faultOfEdge({}), '');
checkIncludes('unknown type', faultOfEdge({ edgeType: 'LIKES' }), "type LIKES isn't");
checkIncludes('no end', faultOfEdge({ toStableId: undefined }), 'an end is missing');
checkIncludes('properties', faultOfEdge({ edgeProperties: ['a'] }), "aren't an object");
checkIncludes('a null on an edge', faultOfEdge({ edgeProperties: { note: null } }), "its property note isn't a text");
checkIncludes('an end never made', faultOfEdge({ toStableId: 's:nobody' }), 's:nobody was never made');

const twice = newKit();
twice.graphKit.makeNode(goodNode);
[{ locator: 'a' }, { locator: 'b' }, { locator: 'a' }].forEach((edgeProperties) =>
	twice.graphKit.addEdge({ edgeType: 'HAS_CLASS', fromStableId: 's:root', toStableId: 's:person', edgeProperties })
);
checkEqual('the same edge twice, and another beside it', twice.finishGraph().faultList.length, 1);

// --------------------------------------------------
// WHEN THE PLUGIN STOPS, ITS FAULT AND THE KIT'S ARE BOTH NAMED

const buildWith = (makeThings, callback) => {
	const answerByMethodName = {
		describeRoot: (request, done) => done('', {}),
		buildGraph: ({ graphKit }, done) => {
			makeThings(graphKit);
			done('the source has a fault');
		},
	};
	const callPlugin = ({ methodName, request }, done) => answerByMethodName[methodName](request, done);
	makeBuildNodes({ callPlugin })({ standardKey: 'sample', standardFacts, parsed: {}, versionFacts }, callback);
};

const makeFaultyNode = (graphKit) => graphKit.makeNode({ ...goodNode, name: '' });
const makeLooseEdge = (graphKit) =>
	graphKit.addEdge({ edgeType: 'HAS_CLASS', fromStableId: 's:root', toStableId: 's:neverMade' });

buildWith(makeFaultyNode, (err) => {
	checkIncludes('the plugin stopped', err, 'the source has a fault');
	checkIncludes('and the kit had a fault', err, 's:person');

	buildWith(makeLooseEdge, (looseError) => {
		checkTrue('what it never reached is no fault', !looseError.includes('s:neverMade'));
		finish();
	});
});
