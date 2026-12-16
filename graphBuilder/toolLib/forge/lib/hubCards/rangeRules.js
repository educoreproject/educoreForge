'use strict';

const byRangeId = (first, second) => (first.rangeId < second.rangeId ? -1 : Number(first.rangeId > second.rangeId));

const optionSetFields = ({ readFact, optionSet }) => ({
	rangeOptionSetId: readFact(optionSet, 'rangeOptionSetId'),
	rangeOptionSetName: readFact(optionSet, 'name'),
	rangeOptionSetDefinition: readFact(optionSet, 'definition'),
	rangeUri: readFact(optionSet, 'uri'),
});

const classFields = ({ readFact, rangeClass }) => ({
	rangeClassId: readFact(rangeClass, 'domainId'),
	rangeClassName: readFact(rangeClass, 'name'),
	rangeClassDefinition: readFact(rangeClass, 'definition'),
	rangeUri: readFact(rangeClass, 'uri'),
});

// What a property may hold. Each rule gives: rangeInName, the range's part in the card's name; rangeFields; rangeNodeList,
// what the card points to; optionSetList, whose values get cards; and faultList.
const rangeRuleByName = {
	singleRangeSlot: ({ readFact, optionSetsOfProperty, classById }) => {
		const fromOptionSet = ({ property, optionSetList }) => {
			const [optionSet] = optionSetList;
			const rangeFields = optionSetFields({ readFact, optionSet });
			return {
				rangeInName: rangeFields.rangeOptionSetId,
				rangeFields,
				rangeNodeList: [optionSet],
				optionSetList: [optionSet],
				faultList: [
					...(optionSetList.length > 1 ? [`${property.stableId}: it has ${optionSetList.length} option sets, and its card can name one`] : []),
					...(rangeFields.rangeOptionSetId && rangeFields.rangeOptionSetName
						? []
						: [`${property.stableId}: its option set ${optionSet.stableId} has no ID or no name`]),
				],
			};
		};

		const fromClass = ({ property, rangeClassId }) => {
			const rangeClass = classById.get(rangeClassId);
			return rangeClass
				? { rangeInName: rangeClassId, rangeFields: classFields({ readFact, rangeClass }), rangeNodeList: [rangeClass], optionSetList: [], faultList: [] }
				: { faultList: [`${property.stableId}: no class has the ID ${rangeClassId}, its range`] };
		};

		return (property) => {
			const optionSetList = optionSetsOfProperty(property);
			const rangeClassId = readFact(property, 'rangeClassId');
			if (optionSetList.length > 0) {
				return fromOptionSet({ property, optionSetList });
			}
			if (rangeClassId !== undefined) {
				return fromClass({ property, rangeClassId });
			}
			const rangeDatatype = readFact(property, 'rangeDatatype');
			return rangeDatatype === undefined
				? { faultList: [`${property.stableId}: it has no option set, class or data type for a range`] }
				: { rangeInName: rangeDatatype, rangeFields: { rangeDatatype }, rangeNodeList: [], optionSetList: [], faultList: [] };
		};
	},

	rangeAsMeaning: ({ readFact, readList, optionSetsOfProperty, rangeClassesOfProperty }) => {
		const describeRange = (idFactName) => (rangeNode) => ({
			rangeNode,
			rangeId: readFact(rangeNode, idFactName),
			rangeName: readFact(rangeNode, 'name'),
		});

		return (property) => {
			const classRangeList = rangeClassesOfProperty(property).map(describeRange('domainId')).sort(byRangeId);
			const optionSetRangeList = optionSetsOfProperty(property).map(describeRange('rangeOptionSetId')).sort(byRangeId);
			const rangeList = [...classRangeList, ...optionSetRangeList];
			return {
				rangeInName: undefined,
				rangeFields: {
					rangeClassIdList: classRangeList.map(({ rangeId }) => rangeId),
					rangeClassNameList: classRangeList.map(({ rangeName }) => rangeName),
					rangeOptionSetIdList: optionSetRangeList.map(({ rangeId }) => rangeId),
					rangeOptionSetNameList: optionSetRangeList.map(({ rangeName }) => rangeName),
					rangeDatatypeList: [...new Set(readList(property, 'rangeDatatype'))].sort(),
				},
				rangeNodeList: rangeList.map(({ rangeNode }) => rangeNode),
				optionSetList: optionSetRangeList.map(({ rangeNode }) => rangeNode),
				faultList: rangeList
					.filter(({ rangeId, rangeName }) => !rangeId || !rangeName)
					.map(({ rangeNode }) => `${property.stableId}: its range ${rangeNode.stableId} has no ID or no name`),
			};
		};
	},
};

module.exports = { rangeRuleByName, optionSetFields };
