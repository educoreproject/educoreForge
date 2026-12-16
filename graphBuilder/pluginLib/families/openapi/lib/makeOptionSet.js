'use strict';

// An option set, its values, and the edge from the node that holds it.
const makeOptionSet =
	({ perStandardLabelByRole, stableIds }) =>
	({ graphKit, optionSet, origin }) => {
		const { stableId, parentStableId, name, description, path, owningName, carriedProperties, memberList } = optionSet;

		graphKit.makeNode({
			role: 'DmeOptionSet',
			perStandardLabel: perStandardLabelByRole.DmeOptionSet,
			stableId,
			name,
			description,
			structural: { parentId: parentStableId, path, owningName },
			carriedProperties,
			origin,
		});
		graphKit.addEdge({ edgeType: 'HAS_OPTION_SET', fromStableId: parentStableId, toStableId: stableId, origin });
		memberList.forEach(({ memberText, ...memberProperties }) => {
			graphKit.addOptionValue({
				optionSetStableId: stableId,
				optionValueStableId: stableIds.forMember({ optionSetStableId: stableId, memberText }),
				perStandardLabel: perStandardLabelByRole.DmeOptionValue,
				name: memberText,
				path: `${path}.${memberText}`,
				owningName: name,
				carriedProperties: memberProperties,
				origin,
			});
		});
	};

module.exports = makeOptionSet;
