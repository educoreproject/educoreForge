'use strict';

const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../../../../test/testKit');
const readTable = require('../readTable');
const makeGuideGraph = require('../makeGuideGraph');

const table = { fileName: 'made-up.tsv', columnNameList: ['conceptName', 'guidePageNumber'] };

// --------------------------------------------------
// READ

checkEqual(
	'rows are numbered from 1',
	readTable({ table, text: 'conceptName\tguidePageNumber\nPerson\t6\nAsset\t7\n' }),
	{
		rowList: [
			{ conceptName: 'Person', guidePageNumber: '6', rowOrdinal: 1 },
			{ conceptName: 'Asset', guidePageNumber: '7', rowOrdinal: 2 },
		],
		faultList: [],
	},
);

const readFaults = (text) => readTable({ table, text }).faultList.join('\n');
checkIncludes('other columns', readFaults('name\tguidePageNumber\nPerson\t6'), 'has other columns than conceptName, guidePageNumber');
checkIncludes('a cell too few', readFaults('conceptName\tguidePageNumber\nPerson'), "row 1 isn't 2 cells");
checkIncludes('a quote', readFaults('conceptName\tguidePageNumber\n"Person"\t6'), "row 1 isn't 2 cells without quotes");

// --------------------------------------------------
// BUILD

const baseNodeListByRole = {
	DmeClass: [{ stableId: 'base/class', propertyByName: { cedsId: 'C1' } }],
	DmeProperty: [{ stableId: 'base/property', propertyByName: { cedsId: 'P1' } }],
};
const conceptRow = (conceptName, rowOrdinal) => ({
	conceptName,
	conceptOrdinal: `${rowOrdinal}`,
	conceptDefinition: 'is made up.',
	guidePageNumber: '6',
	rowOrdinal,
});
const classRow = { className: 'One', classId: 'C1', primaryConcept: 'Person', secondaryConcept: '—', guidePageNumber: '24', rowOrdinal: 1 };
const dateRow = { propertyName: 'Day', propertyId: 'P1', classText: 'One', conceptText: 'Event, Person', guidePageNumber: '40', rowOrdinal: 1 };

const build = ({ classChange = {}, dateChange = {} } = {}) =>
	makeGuideGraph({
		rowListByTableName: {
			concept: [conceptRow('Person', 1), conceptRow('Event', 2)],
			class: [{ ...classRow, ...classChange }],
			dateProperty: [{ ...dateRow, ...dateChange }],
		},
		baseIndex: { nodeListOfRole: ({ role }) => baseNodeListByRole[role] },
		layerIdentity: { layerRootStableId: 'layer/', stableIdFor: ({ kind, naturalName }) => `layer/${kind}/${naturalName}` },
		guideVersion: '14',
	});
const listEdges = ({ edgeList }) => edgeList.map(({ edgeType, fromStableId, toStableId }) => `${fromStableId} ${edgeType} ${toStableId}`);

const graph = build();
checkEqual('a concept', graph.nodeList[0], {
	stableId: 'layer/concept/Person',
	role: 'DmeConcept',
	labels: ['CedsConceptualConcept'],
	propertyByName: {
		name: 'Person',
		definition: 'is made up.',
		description: 'Person: is made up. (CEDS Conceptual Model, CEDS Ontology Guide Version 14)',
		conceptOrdinal: 1,
		guidePageNumber: 6,
		guideRowOrdinal: 1,
		guideVersion: '14',
	},
});
checkEqual('the edges, with no second concept', listEdges(graph), [
	'layer/ DECLARES_CONCEPT layer/concept/Person',
	'layer/ DECLARES_CONCEPT layer/concept/Event',
	'base/class HAS_PRIMARY_CONCEPT layer/concept/Person',
	'base/property HAS_EVENT_DATE_CONCEPT layer/concept/Event',
	'base/property HAS_EVENT_DATE_CONCEPT layer/concept/Person',
]);
checkEqual('the order of a date property’s concepts', graph.edgeList.slice(3).map(({ propertyByName }) => propertyByName.conceptOrdinal), [1, 2]);
checkTrue(
	'a second concept',
	listEdges(build({ classChange: { secondaryConcept: 'Event' } })).includes('base/class HAS_SECONDARY_CONCEPT layer/concept/Event'),
);
checkEqual('no faults', graph.faultList, []);
checkEqual('a class CEDS lacks', build({ classChange: { classId: 'C2' } }).faultList, ['HAS_PRIMARY_CONCEPT, row 1: CEDS has no C2 of that kind']);
checkEqual('a concept the guide lacks', build({ dateChange: { conceptText: 'Persons' } }).faultList, [
	"HAS_EVENT_DATE_CONCEPT, row 1: Persons isn't one of the guide's concepts",
]);

finish();
