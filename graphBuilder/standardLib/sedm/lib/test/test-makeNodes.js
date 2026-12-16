'use strict';

// A graphKit that only writes down what it is asked.

const { makeDeclaredOptionSets } = require('../graph/makeDeclaredOptionSets');
const { makeElementNodes } = require('../graph/makeElementNodes');
const vocabulary = require('../../../../pluginLib/vocabulary/vocabulary');
const { checkEqual, finish } = require('../../../../test/testKit');

const makeGraphKit = () => {
	const madeList = [];
	const graphKit = {
		rootStableId: 'root',
		makeNode: ({ stableId, name }) => madeList.push(`${stableId} is ${name}`),
		addOptionValue: ({ optionValueStableId, name }) => madeList.push(`${optionValueStableId} is ${name}`),
		addEdge: ({ fromStableId, edgeType, toStableId }) => madeList.push(`${fromStableId} ${edgeType} ${toStableId}`),
	};
	return { graphKit, madeList };
};

const makeElement = (elementName, others) => ({
	stableId: `sedm:${elementName}`,
	entityName: 'Box',
	elementName,
	path: `Box / ${elementName}`,
	templateNameList: [],
	optionList: [],
	...others,
});
const elementList = [
	makeElement('Weight', { templateNameList: ['Post ETL'] }),
	makeElement('Colour', { optionList: [{ code: 'R', name: 'Red' }] }),
];

// --------------------------------------------------
// ELEMENTS

const elements = makeGraphKit();
makeElementNodes({ elementList, graphKit: elements.graphKit, vocabulary });
checkEqual('one entity, two elements, one option set', elements.madeList, [
	'sedm:entity/Box is Box',
	'root HAS_CLASS sedm:entity/Box',
	'sedm:Weight is Weight',
	'sedm:entity/Box HAS_PROPERTY sedm:Weight',
	'sedm:Weight REFERENCES sedm:etlTemplate/Post%20ETL',
	'sedm:Colour is Colour',
	'sedm:entity/Box HAS_PROPERTY sedm:Colour',
	'sedm:Colour/optionSet is Colour',
	'sedm:Colour HAS_OPTION_SET sedm:Colour/optionSet',
	'sedm:Colour/optionSet/R is Red',
]);

// --------------------------------------------------
// DECLARED OPTION SETS

const declare = (optionSetByName) => {
	const { graphKit, madeList } = makeGraphKit();
	return { faultList: makeDeclaredOptionSets({ optionSetByName, elementList, graphKit, vocabulary }), madeList };
};

checkEqual('a list of its own', declare({ sizes: { values: [{ name: 'Very big' }, { code: 'S', name: 'Small' }] } }), {
	faultList: [],
	madeList: [
		'sedm:declaredOptionSet/sizes is sizes',
		'root HAS_OPTION_SET sedm:declaredOptionSet/sizes',
		'sedm:declaredOptionSet/sizes/Very%20big is Very big',
		'sedm:declaredOptionSet/sizes/S is Small',
	],
});
checkEqual(
	'a list that the sheet has too',
	declare({ colours: { cedsElementName: 'Colour', values: [{ code: 'R', name: 'Red' }] } }),
	{ faultList: [], madeList: [] },
);
checkEqual(
	'one that says something else, and one whose element has no options',
	declare({
		colours: { cedsElementName: 'Colour', values: [{ code: 'R', name: 'Rose' }] },
		weights: { cedsElementName: 'Weight', values: [] },
	}).faultList,
	[
		"optionSets.colours: its options aren't those of the element Colour in the sheet",
		"optionSets.weights: its options aren't those of the element Weight in the sheet",
	],
);
checkEqual(
	'fields that the graph has no place for',
	declare({
		sizes: { definition: 'How big', values: [{ name: 'Big', extra: 1 }] },
		colours: { cedsElementName: 'Colour', values: [{ code: 'R', name: 'Red', description: 'Like blood' }] },
	}).faultList,
	[
		'optionSets.sizes: nothing says what definition is',
		'optionSets.sizes.values[0]: nothing says what extra is',
		'optionSets.colours.values[0]: nothing says what description is',
	],
);

finish();
