'use strict';

const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { makeHubCards } = require('../lib/hubCards/hubCards');
const { signCard } = require('../lib/hubCards/cardName');

// --------------------------------------------------
// NAMES COPIED FROM THE GOLD

const ctdlPart = { hubName: 'CTDL', hubVersion: 'Release 20260927' };
checkEqual(
	'a term card',
	signCard({ tier: 'term', partByName: { ...ctdlPart, termIri: 'financialAid:FederalUnsubsidizedLoan' } }),
	'004bba8331a1eb542b1d2380e03e3e8a25bb0c475e412332ef7e631856e8eb15'
);
checkEqual(
	'a property card',
	signCard({ tier: 'property', partByName: { ...ctdlPart, canonicalKey: 'ceterms:approvedBy', propertyKey: 'ceterms:approvedBy', domainId: 'ceterms:Diploma' } }),
	'00084cddf2b9ff80cf83401ac9cc9b270e406087fc263cf27cce28e0feefce1f'
);

// --------------------------------------------------
// A MADE-UP STANDARD: two classes, three properties, one option set of two values

const makeNode = (role, stableId, name, more = {}) => ({ stableId, role, labels: [], propertyByName: { name, uri: stableId, ...more } });
const makeEdge = (fromStableId, edgeType, toStableId, propertyByName = {}) => ({ edgeType, fromStableId, toStableId, propertyByName });

const nodeList = [
	makeNode('DmeStandardRoot', 'm:root', 'Made up', { standardKey: 'madeup', snapshotKey: '01', publishedVersion: '1 a', version: '1 a' }),
	makeNode('DmeClass', 'm:Person', 'Person', { description: 'A human' }),
	makeNode('DmeClass', 'm:School', 'School'),
	makeNode('DmeProperty', 'm:id', 'Person Identifier', { classId: 'm:Person', datatype: 'xsd:string' }),
	makeNode('DmeProperty', 'm:idType', 'Has Person Identifier Type', { classId: ['m:School', 'm:Person'] }),
	makeNode('DmeProperty', 'm:lost', 'Lost'),
	makeNode('DmeOptionSet', 'm:Types', 'Types'),
	makeNode('DmeOptionValue', 'm:state', 'State  ID'),
	makeNode('DmeOptionValue', 'm:local', 'Local'),
];
const edgeList = [
	makeEdge('m:Person', 'HAS_PROPERTY', 'm:id'),
	makeEdge('m:Person', 'HAS_PROPERTY', 'm:idType'),
	makeEdge('m:root', 'HAS_PROPERTY', 'm:lost'),
	makeEdge('m:idType', 'HAS_OPTION_SET', 'm:Types'),
	makeEdge('m:Types', 'HAS_VALUE', 'm:state'),
	makeEdge('m:Types', 'HAS_VALUE', 'm:local'),
	makeEdge('m:id', 'REFERENCES', 'm:School'),
	makeEdge('m:id', 'REFERENCES', 'm:Person'),
	makeEdge('m:id', 'REFERENCES', 'm:Person', { locator: 'meta:targetScheme' }),
];
const hubFacts = {
	hubName: 'MADEUP',
	hubNamespace: 'https://example.org/hub/',
	hubDisplayName: 'Made up',
	canonicalKeyName: 'ID',
	canonicalKeyMinted: false,
	baseFieldNames: {
		uri: 'uri',
		name: 'name',
		definition: 'description',
		canonicalKey: 'uri',
		domainId: 'uri',
		allDomainIds: 'classId',
		rangeOptionSetId: 'uri',
		rangeClassId: 'rangeClassId',
		rangeDatatype: 'datatype',
	},
	tierList: ['term', 'property', 'value'],
	rangeAddressing: 'rangeAsMeaning',
	domainAddressing: 'hasPropertyEdges',
	hubVersionSegment: 'whitespaceToUnderscore',
	rootFieldNames: { standardKey: 'standardKey', snapshotKey: 'snapshotKey', publishedVersion: 'publishedVersion', version: 'version', sourceUrl: 'sourceUrl' },
	embedTextTemplateByTier: {
		term: [['termName'], ['termDefinition']],
		property: [['domainName'], ['propertyName'], ['rangeClassNameList', 'rangeDatatype'], ['qualifierNames']],
		value: [['domainName', 'propertyName'], ['valueName']],
	},
	provenanceLabel: { forgeModule: 'a', forgeModuleVersion: 'b' },
};

const makeCards = ({ facts = {}, nodes = nodeList, edges = edgeList, hubVersion = '1 a' } = {}) =>
	makeHubCards({
		hubFacts: { ...hubFacts, ...facts },
		standardFacts: { standardSource: 'MADEUP', stableUriPropertyName: 'uri' },
		versionFacts: { version: hubVersion },
		rootStableId: 'm:root',
		nodeList: nodes,
		edgeList: edges,
	});

// The cards as a person would list them: each by its search text, with what it points to.
const listCards = (made) => {
	const cardList = made.nodeList.filter(({ role }) => role === 'HubReference');
	const textById = new Map(cardList.map(({ stableId, propertyByName }) => [stableId, `card(${propertyByName.embedText})`]));
	return cardList.map(({ stableId, propertyByName }) => ({
		tier: propertyByName.referenceTier,
		text: propertyByName.embedText,
		pointsTo: made.edgeList
			.filter((edge) => edge.fromStableId === stableId && edge.edgeType !== 'IN_HUB')
			.map((edge) => `${edge.edgeType.replace('HAS_MADEUP_', '')} ${textById.get(edge.toStableId) || edge.toStableId}`),
	}));
};

// --------------------------------------------------
// RANGES THAT DESCRIBE, CLASSES FROM THE EDGES

const described = makeCards();
checkEqual('no faults', described.faultList, []);
checkEqual('how many of each', described.hubCardCountByTier, { term: 8, property: 2, value: 2 });
checkEqual('a property without a class gets none', described.skippedProperties, [{ stableId: 'm:lost', name: 'Lost' }]);
checkEqual('the cards', listCards(described).slice(6), [
	{ tier: 'term', text: 'State ID', pointsTo: ['TERM m:state'] },
	{ tier: 'term', text: 'Local', pointsTo: ['TERM m:local'] },
	{
		tier: 'property',
		text: 'Person · Person Identifier · Person · School',
		pointsTo: ['DOMAIN m:Person', 'PROPERTY m:id', 'RANGE m:Person', 'RANGE m:School', 'HAS_TERM_REFERENCE card(Person Identifier)'],
	},
	{
		tier: 'property',
		text: 'Person · Has Person Identifier Type',
		pointsTo: ['DOMAIN m:Person', 'PROPERTY m:idType', 'RANGE m:Types', 'HAS_TERM_REFERENCE card(Has Person Identifier Type)'],
	},
	{
		tier: 'value',
		text: 'Person · Has Person Identifier Type · State ID',
		pointsTo: ['DOMAIN m:Person', 'PROPERTY m:idType', 'RANGE m:Types', 'VALUE m:state'],
	},
	{
		tier: 'value',
		text: 'Person · Has Person Identifier Type · Local',
		pointsTo: ['DOMAIN m:Person', 'PROPERTY m:idType', 'RANGE m:Types', 'VALUE m:local'],
	},
]);

const findCard = (made, text) => made.nodeList.find(({ propertyByName }) => propertyByName.embedText === text).propertyByName;
checkEqual('a term card says what its term means', findCard(described, 'Person · A human').termDefinition, 'A human');

const hubNode = described.nodeList.find(({ role }) => role === 'HubDefinition');
checkEqual('the hub', [hubNode.stableId, hubNode.propertyByName.version, hubNode.propertyByName.sourceProvenance], [
	'https://example.org/hub/hubDefinition/MADEUP',
	'1 a',
	'{"standardKey":"madeup","snapshotKey":"01","publishedVersion":"1 a","sourceVersion":"1 a","forgeModule":"a","forgeModuleVersion":"b"}',
]);
checkEqual('every card is in the hub', described.edgeList.filter(({ edgeType, toStableId }) => edgeType === 'IN_HUB' && toStableId === hubNode.stableId).length, 12);
const aCard = described.nodeList.find(({ propertyByName }) => propertyByName.referenceTier === 'property');
checkEqual('a card', [aCard.stableId.startsWith('https://example.org/hub/1_a/'), aCard.propertyByName.qualifierKeys, aCard.propertyByName.rangeClassIdList], [
	true,
	[],
	['m:Person', 'm:School'],
]);

// --------------------------------------------------
// ONE RANGE IN THE NAME, CLASSES FROM THE PROPERTY, AND QUALIFIED CARDS

const qualifyingFacts = {
	rangeAddressing: 'singleRangeSlot',
	domainAddressing: 'domainFields',
	qualifiedReference: { typePropertyPattern: '^Has (.+) Identifier Type$', tokenNamesForStem: ['{stem} Identifier', 'Has {stem} Identifier'] },
};
const qualified = makeCards({ facts: qualifyingFacts });
checkEqual('the type is in two classes, and qualifies only where it has an edge', qualified.hubCardCountByTier, { term: 8, property: 5, value: 4 });
checkEqual('a qualified card', listCards(qualified).at(-1), {
	tier: 'property',
	text: 'Person · Person Identifier · xsd:string · Local',
	pointsTo: ['DOMAIN m:Person', 'PROPERTY m:id', 'QUALIFIER m:local', 'HAS_TERM_REFERENCE card(Person Identifier)'],
});
const typedValuePart = { hubName: 'MADEUP', hubVersion: '1 a', domainId: 'm:Person', propertyKey: 'm:idType', range: 'm:Types', canonicalKey: 'm:local', valueKey: 'm:local' };
checkEqual(
	'the range is in the name of a value card',
	qualified.nodeList.some(({ propertyByName }) => propertyByName.addressSignature === signCard({ tier: 'value', partByName: typedValuePart })),
	true
);
const renamed = nodeList.map((node) => (node.stableId === 'm:id' ? makeNode('DmeProperty', 'm:id', 'Number', { classId: 'm:Person', datatype: 'xsd:string' }) : node));
checkEqual('a type of nothing is reported', makeCards({ facts: qualifyingFacts, nodes: renamed }).unmatchedTypeProperties, [
	{ classStableId: 'm:Person', typePropertyStableId: 'm:idType', matchCount: 0 },
]);

// --------------------------------------------------
// WHAT STOPS IT

const faultsOf = (request) => makeCards(request).faultList.join('; ');
const withNode = (node) => nodeList.map((other) => (other.stableId === node.stableId ? node : other));

checkIncludes('a term without a name', faultsOf({ nodes: withNode(makeNode('DmeClass', 'm:School', '')) }), 'the term card of m:School has no name, termName');
checkIncludes('two terms with one address', faultsOf({ nodes: [...nodeList, makeNode('DmeClass', 'm:Other', 'Other', { uri: 'm:Person' })] }), 'm:Other has the address of another card');
checkIncludes(
	'a class that is not there',
	faultsOf({ facts: qualifyingFacts, nodes: withNode(makeNode('DmeProperty', 'm:id', 'Person Identifier', { classId: 'm:Nobody', datatype: 'xsd:string' })) }),
	'm:id: no class has the ID m:Nobody'
);
checkIncludes(
	'a range that is not there',
	faultsOf({ facts: qualifyingFacts, nodes: withNode(makeNode('DmeProperty', 'm:id', 'Person Identifier', { classId: 'm:Person', rangeClassId: 'm:Nobody' })) }),
	'm:id: no class has the ID m:Nobody, its range'
);
checkIncludes(
	'no range at all',
	faultsOf({ facts: qualifyingFacts, nodes: withNode(makeNode('DmeProperty', 'm:id', 'Person Identifier', { classId: 'm:Person' })) }),
	'm:id: it has no option set, class or data type for a range'
);
checkIncludes(
	'two option sets and one place',
	faultsOf({ facts: qualifyingFacts, nodes: [...nodeList, makeNode('DmeOptionSet', 'm:More', 'More')], edges: [...edgeList, makeEdge('m:idType', 'HAS_OPTION_SET', 'm:More')] }),
	'm:idType: it has 2 option sets'
);
checkIncludes('a locator nobody has judged', faultsOf({ edges: [...edgeList, makeEdge('m:id', 'REFERENCES', 'm:School', { locator: 'new' })] }), 'is the locator new a range?');
checkIncludes('a rule that is not there', faultsOf({ facts: { rangeAddressing: 'constructor' } }), 'rangeAddressing is constructor');
checkIncludes('a hub named otherwise', faultsOf({ facts: { hubName: 'OTHER' } }), 'hubName is OTHER');
checkIncludes('a version with a slash', faultsOf({ hubVersion: '1/2' }), "can't stand in a card's address");
checkEqual('no hub, no change', 'nodeList' in makeHubCards({ hubFacts: null }), false);

finish();
