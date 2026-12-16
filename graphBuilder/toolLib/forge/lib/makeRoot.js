'use strict';

const { assembleNode } = require('./assembleNode');
const { makeSearchText } = require('./makeSearchText');

const coreVersion = '2.0.0';

const mappingInstructionFor = ({ stableUriPropertyName }) =>
	JSON.stringify({
		hubAnchorPropertyNameByHub: {},
		hubOptionAnchorPropertyNameByHub: {},
		crosswalkPrefix: [],
		crosswalkResolveProperty: stableUriPropertyName,
	});

const withoutNulls = (propertyByName) =>
	Object.fromEntries(Object.entries(propertyByName).filter(([, propertyValue]) => propertyValue !== null));

const makeRoot = ({ standardFacts, versionFacts, describedRoot }) => {
	const { standardSource, standardDisplayName, stableUriPropertyName } = standardFacts;
	const role = 'DmeStandardRoot';

	return assembleNode({
		standardFacts,
		role,
		labelList: [standardFacts.rootLabel, role],
		stableId: standardFacts.rootStableIdFrom === 'sourceUrl' ? versionFacts.sourceUrl : standardFacts.rootStableId,
		propertyByName: withoutNulls({
			name: standardSource,
			searchText: makeSearchText({ role, searchTextElement: { standardName: standardDisplayName, name: standardSource } }),
			coreVersion,
			mappingInstruction: mappingInstructionFor({ stableUriPropertyName }),

			standardKey: standardFacts.standardKey,
			standardName: standardDisplayName,
			stableUriPropertyName,
			parserVersion: standardFacts.parserVersion,
			standardKind: standardFacts.standardKind,
			standardUsageTips: standardFacts.standardUsageTips,
			nativeIdentifierPropertyName: standardFacts.nativeIdentifierPropertyName,
			standardFamily: standardFacts.standardFamily,
			releaseLabel: standardFacts.releaseLabel,
			descriptionSource: standardFacts.descriptionSource,

			...versionFacts,

			description: describedRoot.description,
			...describedRoot.extraProperties,
		}),
	});
};

module.exports = { makeRoot };
