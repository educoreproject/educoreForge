'use strict';

const { rangeRuleByName, optionSetFields } = require('./rangeRules');
const { domainRuleByName } = require('./domainRules');

// The cards of a property in a class, and of each of its values there.
const makePropertyCards = ({ base, cardMaker, hubFacts, termCardIdByStableId }) => {
	const { nodesByRole, readFact, classById, valuesOfOptionSet } = base;
	const { makeCard, slotEdgeType, noteFault } = cardMaker;
	const findRange = rangeRuleByName[hubFacts.rangeAddressing](base);
	const findClassIds = domainRuleByName[hubFacts.domainAddressing](base);

	// --------------------------------------------------
	// WHAT ALL CARDS OF A PROPERTY IN A CLASS SAY

	const describePlace = ({ property, classNode }) => ({
		fieldByName: {
			domainId: readFact(classNode, 'domainId'),
			domainName: readFact(classNode, 'name'),
			domainDefinition: readFact(classNode, 'definition'),
			domainUri: readFact(classNode, 'uri'),
			propertyKey: readFact(property, 'canonicalKey'),
			propertyName: readFact(property, 'name'),
			propertyDefinition: readFact(property, 'definition'),
			propertyNotation: readFact(property, 'notation'),
			propertyDataType: readFact(property, 'dataType'),
			propertyTextFormat: readFact(property, 'textFormat'),
			propertyUri: readFact(property, 'uri'),
			qualifierKeys: [],
		},
		linkList: [
			[slotEdgeType('DOMAIN'), classNode.stableId],
			[slotEdgeType('PROPERTY'), property.stableId],
		],
	});

	// --------------------------------------------------
	// ONE CARD

	// qualifier: the value that says which kind of the property is meant, on a qualified card only.
	const makePropertyCard = ({ property, classNode, range, qualifier }) => {
		const { fieldByName, linkList } = describePlace({ property, classNode });
		makeCard({
			tier: 'property',
			what: `${property.stableId} in ${classNode.stableId}`,
			fieldByName: {
				...fieldByName,
				...range.rangeFields,
				name: fieldByName.propertyName,
				canonicalKey: fieldByName.propertyKey,
				anchorUri: fieldByName.propertyUri,
				...(qualifier && {
					qualifierKeys: [readFact(qualifier, 'canonicalKey')],
					qualifierNames: [readFact(qualifier, 'name')],
				}),
			},
			rangeInName: range.rangeInName,
			linkList: [
				...linkList,
				...range.rangeNodeList.map(({ stableId }) => [slotEdgeType('RANGE'), stableId]),
				...(qualifier ? [[slotEdgeType('QUALIFIER'), qualifier.stableId]] : []),
				['HAS_TERM_REFERENCE', termCardIdByStableId.get(property.stableId)],
			],
		});
	};

	const makeValueCard = ({ property, classNode, optionSet, value }) => {
		const { fieldByName, linkList } = describePlace({ property, classNode });
		const valueKey = readFact(value, 'canonicalKey');
		const valueName = readFact(value, 'name');
		const valueUri = readFact(value, 'uri');
		const rangeFields = optionSetFields({ readFact, optionSet });
		makeCard({
			tier: 'value',
			what: `${value.stableId} of ${property.stableId} in ${classNode.stableId}`,
			fieldByName: {
				...fieldByName,
				...rangeFields,
				name: valueName,
				canonicalKey: valueKey,
				valueKey,
				valueName,
				valueDefinition: readFact(value, 'definition'),
				valueNotation: readFact(value, 'notation'),
				valuePrefLabel: readFact(value, 'prefLabel'),
				valueUri,
				anchorUri: valueUri,
			},
			rangeInName: rangeFields.rangeOptionSetId,
			linkList: [...linkList, [slotEdgeType('RANGE'), optionSet.stableId], [slotEdgeType('VALUE'), value.stableId]],
		});
	};

	// --------------------------------------------------
	// EVERY PROPERTY IN EACH OF ITS CLASSES

	const makeCardsOfProperty = ({ property, classIdList }) => {
		const range = findRange(property);
		range.faultList.forEach(noteFault);
		if (range.faultList.length > 0) {
			return;
		}
		classIdList.forEach((classId) => {
			const classNode = classById.get(classId);
			if (!classNode) {
				noteFault(`${property.stableId}: no class has the ID ${classId}`);
				return;
			}
			makePropertyCard({ property, classNode, range });
			range.optionSetList.forEach((optionSet) =>
				valuesOfOptionSet(optionSet).forEach((value) => makeValueCard({ property, classNode, optionSet, value }))
			);
		});
	};

	// A card is a property in a class, so a property without one gets none.
	const placedList = nodesByRole.DmeProperty.map((property) => ({ property, classIdList: findClassIds(property) }));
	placedList.filter(({ classIdList }) => classIdList.length > 0).forEach(makeCardsOfProperty);

	return {
		makePropertyCard,
		findRange,
		skippedProperties: placedList
			.filter(({ classIdList }) => classIdList.length === 0)
			.map(({ property }) => ({ stableId: property.stableId, name: readFact(property, 'name') })),
	};
};

module.exports = { makePropertyCards };
