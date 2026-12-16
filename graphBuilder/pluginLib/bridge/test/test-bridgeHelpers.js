'use strict';

const describeCards = require('../describeCards');
const describeSubjects = require('../describeSubjects');
const findByProperty = require('../findByProperty');
const makeListedBridge = require('../makeListedBridge');
const readLinks = require('../readLinks');
const readNodes = require('../readNodes');
const splitNameIntoIdeas = require('../splitNameIntoIdeas');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const makeNode = (stableId, role, label, propertyByName) => ({
	stableId,
	sourceName: 'MADE',
	role,
	labels: [label],
	propertyByName,
});
const block = {
	nodeByStableId: new Map(
		[
			makeNode('p2', 'DmeProperty', 'MadeProperty', { name: 'begin', parentId: 'c1', code: 'x' }),
			makeNode('p1', 'DmeProperty', 'MadeProperty', { parentId: 'c2', code: 'x', size: 3 }),
			makeNode('c1', 'DmeClass', 'MadeClass', { name: 'Stay', description: '  A stay. ', code: 'y' }),
			makeNode('c2', 'DmeClass', 'MadeClass', { name: 'Visit', description: ' ' }),
			makeNode('card', 'HubReference', 'MadeCard', {
				name: 'made:startDate',
				domainName: 'made:Stay',
				qualifierNames: 'made:Long',
				kinds: ['made:A', '12:B'],
			}),
		].map((node) => [node.stableId, node]),
	),
	edgeList: [
		{ edgeType: 'HAS', fromStableId: 'c2', toStableId: 'p1' },
		{ edgeType: 'HAS', fromStableId: 'c1', toStableId: 'p2' },
		{ edgeType: 'OTHER', fromStableId: 'c1', toStableId: 'c2' },
	],
};

// --------------------------------------------------
// NAMES INTO IDEAS

const ideasOf = (...nameList) => splitNameIntoIdeas({ nameList }).ideaList.join(' ');
checkEqual('capitals', ideasOf('StudentSchoolAssociation'), 'student school association');
checkEqual('a run of capitals', ideasOf('URLType'), 'url type');
checkEqual('underscores', ideasOf('date_of_birth'), 'date birth');
checkEqual('small words', ideasOf('the Name of the Person'), 'name person');
checkEqual('repeats', ideasOf('Person', 'PersonName'), 'person name');

// --------------------------------------------------
// READING

const idsOf = ({ nodeList }) => nodeList.map(({ stableId }) => stableId);
checkEqual('by label', idsOf(readNodes({ block, label: 'MadeProperty' })), ['p1', 'p2']);
checkEqual('by role', idsOf(readNodes({ block, roleList: ['DmeClass'] })), ['c1', 'c2']);
checkEqual('by ID', idsOf(readNodes({ block, stableIdList: ['p2', 'c1'] })), ['c1', 'p2']);
checkEqual(
	'links in order',
	readLinks({ block, edgeTypeList: ['HAS'] }).edgeList.map(({ toStableId }) => toStableId),
	['p2', 'p1'],
);
const found = findByProperty({ block, propertyName: 'code', valueList: ['y', 'q'] });
checkEqual('found, and not found', found, { error: '', stableIdList: ['c1', null] });
const doubled = findByProperty({ block, propertyName: 'code', valueList: ['x'] });
checkIncludes('two nodes are an error', doubled.error, "code 'x' is on both p2 and p1");

// --------------------------------------------------
// DESCRIPTIONS

checkEqual(
	'elements',
	describeSubjects({
		elementList: [
			{ stableId: 'p2', contextName: 'Front' },
			{ stableId: 'p1', contextName: null },
		],
		block,
		shownFieldNameList: ['place', 'name', 'size'],
		computeFieldByName: { place: ({ contextName }) => contextName },
	}).descriptionList,
	[
		{
			stableId: 'p2',
			fieldList: [
				{ fieldName: 'place', value: 'Front' },
				{ fieldName: 'name', value: 'begin' },
			],
			owningDefinition: 'A stay.',
		},
		{
			stableId: 'p1',
			fieldList: [
				{ fieldName: 'name', value: 'p1' },
				{ fieldName: 'size', value: 3 },
			],
			owningDefinition: null,
		},
	],
);
checkEqual(
	'a card',
	describeCards({
		elementList: [{ stableId: 'card', contextName: null }],
		block,
		shownFieldNameList: ['name', 'domainName', 'kinds', 'absent', 'componentIdeaList'],
		hiddenPrefixList: ['made:'],
	}).descriptionList,
	[
		{
			stableId: 'card',
			fieldList: [
				{ fieldName: 'name', value: 'startDate (Long)' },
				{ fieldName: 'domainName', value: 'Stay' },
				{ fieldName: 'kinds', value: ['A', '12:B'] },
				{ fieldName: 'componentIdeaList', value: 'stay, start, date, long' },
			],
			owningDefinition: null,
		},
	],
);

// --------------------------------------------------
// A BRIDGE MADE FROM FACTS

const bridge = makeListedBridge({
	bridgeFacts: {
		candidateNoun: null,
		forbiddenPatternList: [],
		pairingList: [
			{ pairingName: 'all', targetStandardKey: 'other', subjectLabel: 'MadeProperty', subjectListFile: null },
			{ pairingName: 'listed', targetStandardKey: 'other', subjectLabel: 'MadeProperty', subjectListFile: 'some.json' },
		],
	},
	subjectIdListByFileName: { 'some.json': ['p2'] },
	changes: { findStatedLinks: (request, callback) => callback('', 'its own') },
});
const subjectIdsOf = (pairingName) => {
	let stableIdList;
	bridge.chooseSubjects({ pairing: { pairingName }, sourceBlock: block }, (err, { subjectList }) => {
		stableIdList = subjectList.map(({ stableId }) => stableId);
	});
	return stableIdList;
};
checkEqual('every element with the label', subjectIdsOf('all'), ['p1', 'p2']);
checkEqual('the listed elements', subjectIdsOf('listed'), ['p2']);
bridge.resolveStatedTarget({ statedTargetList: ['c1', 'nowhere'], block }, (err, result) =>
	checkEqual('stated targets', result, { targetStableIdList: ['c1', null] }),
);
makeListedBridge({ bridgeFacts: { pairingList: [] } }).findStatedLinks(
	{ pairing: { pairingName: 'stated', matchBasis: 'declared' } },
	(err) => checkIncludes('nobody reads what it states', err, 'stated is declared'),
);
bridge.findStatedLinks({}, (err, result) => checkEqual('a method of its own', result, 'its own'));

finish();
