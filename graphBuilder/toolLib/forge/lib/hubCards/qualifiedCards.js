'use strict';

// Some properties need another beside them to say which kind is meant, as an identifier does: whose identifier is it? Such a
// property gets a card for each kind. Gives the properties that name a kind of nothing, or of more than one property.
const makeQualifiedCards = ({ base, hubFacts, makePropertyCard, findRange }) => {
	const { qualifiedReference } = hubFacts;
	if (!qualifiedReference) {
		return { unmatchedTypeProperties: [] };
	}
	const { nodesByRole, readFact, propertiesOfClass, optionSetsOfProperty, valuesOfOptionSet } = base;
	const typePropertyExpression = new RegExp(qualifiedReference.typePropertyPattern);

	// --------------------------------------------------
	// FIND THE PAIRS: a class's properties here are those it has an edge to, whatever domainAddressing says

	const pairList = nodesByRole.DmeClass.flatMap((classNode) => {
		const propertyList = propertiesOfClass(classNode);
		return propertyList
			.map((typeProperty) => ({ typeProperty, stemMatch: typePropertyExpression.exec(readFact(typeProperty, 'name') || '') }))
			.filter(({ typeProperty, stemMatch }) => stemMatch && optionSetsOfProperty(typeProperty).length > 0)
			.map(({ typeProperty, stemMatch: [, stem] }) => {
				const wantedNameList = qualifiedReference.tokenNamesForStem.map((nameTemplate) => nameTemplate.split('{stem}').join(stem));
				const matchedList = propertyList.filter((property) => wantedNameList.includes(readFact(property, 'name')));
				return { classNode, typeProperty, matchedList };
			});
	});

	// --------------------------------------------------
	// MAKE THEIR CARDS

	pairList
		.filter(({ matchedList }) => matchedList.length === 1)
		.map(({ classNode, typeProperty, matchedList: [property] }) => ({ classNode, typeProperty, property, range: findRange(property) }))
		// The faults of a range were named when the property's plain cards were made.
		.filter(({ range }) => range.faultList.length === 0)
		.forEach(({ classNode, typeProperty, property, range }) => {
			optionSetsOfProperty(typeProperty)
				.flatMap(valuesOfOptionSet)
				.forEach((qualifier) => makePropertyCard({ property, classNode, range, qualifier }));
		});

	return {
		unmatchedTypeProperties: pairList
			.filter(({ matchedList }) => matchedList.length !== 1)
			.map(({ classNode, typeProperty, matchedList }) => ({
				classStableId: classNode.stableId,
				typePropertyStableId: typeProperty.stableId,
				matchCount: matchedList.length,
			})),
	};
};

module.exports = { makeQualifiedCards };
