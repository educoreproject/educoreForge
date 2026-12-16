'use strict';

const { chooseSubjects } = require('../lib/bridge/chooseSubjects');
const { checkEqual, finish } = require('../../../test/testKit');

const questionList = [
	{ stableId: 'q/changed', propertyByName: { sharedBlock: 'SIF_Metadata' } },
	{ stableId: 'q/code', propertyByName: { description: 'A code. It corresponds to the global CEDS Id 000102 of old.' } },
	{ stableId: 'q/name', propertyByName: { sharedBlock: 'model', description: 'What it is called' } },
];
const objectNameByFieldId = { f1: 'Student', f2: 'School', f3: 'Pupil', f4: 'Student', f5: 'School', f6: 'School' };
const nodeByStableId = new Map(
	Object.entries(objectNameByFieldId).map(([stableId, objectName]) => [stableId, { propertyByName: { objectName } }]),
);
const instanceEdgeList = [
	['q/changed', 'f4'],
	['q/changed', 'f5'],
	['q/code', 'f6'],
	['q/name', 'f1'],
	['q/name', 'f2'],
	['q/name', 'f3'],
].map(([fromStableId, toStableId]) => ({ fromStableId, toStableId }));
const domainByObjectName = { Student: 'Person', Pupil: 'Person', School: 'Organization' };

const choose = (changes) =>
	chooseSubjects({ questionList, instanceEdgeList, nodeByStableId, domainByObjectName, isSplitByObjectDomain: true, ...changes });

checkEqual('once for each domain, and what states its answer not at all', choose({}), {
	err: '',
	subjectList: [
		{ stableId: 'q/changed', contextName: null, instanceStableIdList: ['f4', 'f5'] },
		{ stableId: 'q/name', contextName: 'Organization', instanceStableIdList: ['f2'] },
		{ stableId: 'q/name', contextName: 'Person', instanceStableIdList: ['f1', 'f3'] },
	],
});
checkEqual('once for each question', choose({ isSplitByObjectDomain: false }), {
	err: '',
	subjectList: [
		{ stableId: 'q/changed', contextName: null, instanceStableIdList: ['f4', 'f5'] },
		{ stableId: 'q/name', contextName: null, instanceStableIdList: ['f1', 'f2', 'f3'] },
	],
});
checkEqual('an object without a domain', choose({ domainByObjectName: { Student: 'Person', School: 'Organization' } }), {
	err: 'objectDomains.json has no domain for the object Pupil',
	subjectList: [],
});

finish();
