'use strict';

// What a forge plugin promises beyond the fields of its results. What it makes through graphKit is
// checked there, as it is made.

const { checkLayer } = require('./lib/checkLayer');
const { patternFault } = require('./lib/patternFault');

const listUnknown = ({ wordList, knownList, what }) =>
	wordList.filter((word) => !knownList.includes(word)).map((word) => `${word} is not a known ${what}`);

// --------------------------------------------------
// describeStandard

const checkRootId = ({ rootStableIdFrom, rootStableId, stableIdPattern }) => {
	if (rootStableIdFrom === 'sourceUrl') {
		return rootStableId === undefined ? [] : ['rootStableId must be absent when the source address names the root'];
	}
	return rootStableId !== undefined && new RegExp(stableIdPattern.pattern).test(rootStableId)
		? []
		: [`rootStableId ${rootStableId} does not fit stableIdPattern`];
};

const describeStandard = ({ pluginName, result, vocabulary }) => {
	const { standardKey, standardKind, stableIdPattern, nonEmbeddableRoleList, embedTextFacts } = result;
	const roleList = [...vocabulary.pluginRoleList, ...vocabulary.toolRoleList];
	const fault = patternFault(stableIdPattern.pattern);
	return [
		...(standardKey === pluginName ? [] : [`standardKey is ${standardKey}, and the folder is ${pluginName}`]),
		...listUnknown({ wordList: [standardKind], knownList: vocabulary.standardKindList, what: 'standardKind' }),
		...listUnknown({ wordList: nonEmbeddableRoleList, knownList: roleList, what: 'role' }),
		...listUnknown({
			wordList: Object.keys(embedTextFacts ? embedTextFacts.textPropertyListByRole : {}),
			knownList: roleList,
			what: 'role',
		}),
		...(fault ? [fault] : checkRootId(result)),
	];
};

// --------------------------------------------------
// describeSource, describeRoot, describeHub

const describeSource = ({ result }) => (result.sourceFiles.length > 0 ? [] : ['sourceFiles is empty']);

const describeRoot = ({ result: { extraProperties = {} }, reference: standardFacts }) =>
	Object.keys(extraProperties)
		.filter((propertyName) => !standardFacts.rootExtraPropertyNameList.includes(propertyName))
		.map((propertyName) => `${propertyName} is not in the facts' rootExtraPropertyNameList`);

const describeHub = ({ result: { hubFacts }, reference: standardFacts }) =>
	hubFacts === null || hubFacts.hubName === standardFacts.standardSource
		? []
		: [`hubName is ${hubFacts.hubName}, and the standardSource is ${standardFacts.standardSource}`];

module.exports = { describeStandard, describeSource, describeRoot, describeHub, buildLayer: checkLayer };
