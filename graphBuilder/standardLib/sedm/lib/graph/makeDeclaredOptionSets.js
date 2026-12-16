'use strict';

// Makes the option sets that the structures file has itself, and gives a list of faults.
//
// Such a list can name an element, and then it says again what the sheet says of that element. The
// element has its options already, so the list gets no node. But it must say the same.

const { listUnknownFields } = require('./listUnknownFields');
const stableIds = require('./stableIds');

const optionSetFieldList = ['cedsElementName', 'values'];
const ownValueFieldList = ['code', 'name', 'description'];
const restatedValueFieldList = ['code', 'name'];

const makeDeclaredOptionSets = ({ optionSetByName, elementList, graphKit, vocabulary }) => {
	const { rootStableId } = graphKit;

	const saysTheSame = ({ cedsElementName, values }) => {
		const declaredText = JSON.stringify(values.map(({ code, name }) => [code, name]));
		const sheetTextList = elementList
			.filter(({ elementName, optionList }) => elementName === cedsElementName && optionList.length > 0)
			.map(({ optionList }) => JSON.stringify(optionList.map(({ code, name }) => [code, name])));
		return sheetTextList.length > 0 && sheetTextList.every((sheetText) => sheetText === declaredText);
	};

	const makeOptionSet = ([optionSetName, { values }]) => {
		const optionSetStableId = stableIds.forDeclaredOptionSet({ optionSetName });
		const path = `optionSets.${optionSetName}`;
		graphKit.makeNode({
			role: 'DmeOptionSet',
			perStandardLabel: 'SedmOptionSet',
			stableId: optionSetStableId,
			name: optionSetName,
			structural: { parentId: rootStableId, path },
			origin: path,
		});
		graphKit.addEdge({
			edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeOptionSet' }),
			fromStableId: rootStableId,
			toStableId: optionSetStableId,
			origin: path,
		});
		values.forEach(({ code, name, description }) =>
			graphKit.addOptionValue({
				optionSetStableId,
				optionValueStableId: stableIds.forOption({ optionSetStableId, optionName: code || name }),
				perStandardLabel: 'SedmOptionValue',
				name,
				description,
				path: `${path}.${name}`,
				owningName: optionSetName,
				carriedProperties: { code },
				origin: path,
			}),
		);
	};

	const listUnknownOfSet = ([optionSetName, optionSet]) => {
		const place = `optionSets.${optionSetName}`;
		const knownNameList = optionSet.cedsElementName ? restatedValueFieldList : ownValueFieldList;
		return [
			...listUnknownFields({ found: optionSet, knownNameList: optionSetFieldList, place }),
			...optionSet.values.flatMap((optionValue, index) =>
				listUnknownFields({ found: optionValue, knownNameList, place: `${place}.values[${index}]` }),
			),
		];
	};

	const [restatedList, ownList] = [true, false].map((isRestated) =>
		Object.entries(optionSetByName).filter(([, { cedsElementName }]) => Boolean(cedsElementName) === isRestated),
	);
	ownList.forEach(makeOptionSet);

	const unknownFieldFaultList = Object.entries(optionSetByName).flatMap(listUnknownOfSet);
	const contradictionFaultList = restatedList
		.filter(([, optionSet]) => !saysTheSame(optionSet))
		.map(([optionSetName, { cedsElementName }]) => `optionSets.${optionSetName}: its options aren't those of the element ${cedsElementName} in the sheet`);
	return [...unknownFieldFaultList, ...contradictionFaultList];
};

module.exports = { makeDeclaredOptionSets };
