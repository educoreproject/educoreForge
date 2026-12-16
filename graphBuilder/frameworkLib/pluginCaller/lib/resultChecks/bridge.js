'use strict';

// What a bridge plugin promises beyond the fields of its results: that every ID it gives is in the
// block it was shown, and that nothing is there twice.

const { findRepeated } = require('./lib/findRepeated');
const { patternFault } = require('./lib/patternFault');

const listNotInBlock = ({ stableIdList, block }) =>
	stableIdList
		.filter((stableId) => !block.nodeByStableId.has(stableId))
		.map((stableId) => `${stableId} is not in the block`);

// --------------------------------------------------
// listPairings
// Which fields belong to which matchBasis is in the method's specification, as onMatchBasisList.

const checkBasisFields = ({ pairing, methodSpecification }) => {
	const { pairingName, matchBasis } = pairing;
	const [{ fieldList }] = methodSpecification.resultFieldList;
	return fieldList
		.filter(({ onMatchBasisList }) => onMatchBasisList)
		.map(({ fieldName, onMatchBasisList }) => ({
			fieldName,
			belongs: onMatchBasisList.includes(matchBasis),
			isThere: pairing[fieldName] !== undefined,
		}))
		.filter(({ belongs, isThere }) => belongs !== isThere)
		.map(({ fieldName, belongs }) =>
			belongs
				? `${pairingName} is ${matchBasis} and has no ${fieldName}`
				: `${pairingName} is ${matchBasis}, and ${fieldName} does not belong in it`,
		);
};

const listPairings = ({ pluginName, result: { pairingList }, methodSpecification }) => {
	const placeList = pairingList.map(
		({ targetStandardKey, matchBasis, discriminator }) =>
			`target ${targetStandardKey}, matchBasis ${matchBasis}, discriminator '${discriminator}'`,
	);
	return [
		...findRepeated(pairingList.map(({ pairingName }) => pairingName)).map((name) => `two pairings are called ${name}`),
		...findRepeated(placeList).map((place) => `two pairings have ${place}`),
		...pairingList
			.filter(({ targetStandardKey }) => targetStandardKey === pluginName)
			.map(({ pairingName }) => `${pairingName} has the standard itself as its target`),
		...pairingList.flatMap((pairing) => checkBasisFields({ pairing, methodSpecification })),
	];
};

// --------------------------------------------------
// describeAsTarget

const describeAsTarget = ({ result: { forbiddenPatternList } }) =>
	forbiddenPatternList.map(patternFault).filter(Boolean);

// --------------------------------------------------
// chooseSubjects

const checkInstances = ({ subject: { stableId, instanceStableIdList }, block }) => {
	if (instanceStableIdList === null) {
		return [];
	}
	if (!Array.isArray(instanceStableIdList)) {
		return [`instanceStableIdList of ${stableId} is neither a list nor null`];
	}
	return [
		...listNotInBlock({ stableIdList: instanceStableIdList, block }),
		...findRepeated(instanceStableIdList).map((instance) => `${stableId} has the instance ${instance} twice`),
	];
};

const chooseSubjects = ({ request: { sourceBlock: block }, result: { subjectList } }) => [
	...listNotInBlock({ stableIdList: subjectList.map(({ stableId }) => stableId), block }),
	...findRepeated(
		subjectList.map(({ stableId, contextName }) =>
			contextName === null ? stableId : `${stableId} in the context ${contextName}`,
		),
	).map((place) => `${place} is asked about twice`),
	...subjectList.flatMap((subject) => checkInstances({ subject, block })),
];

// --------------------------------------------------
// describeElements

const describeElements = ({ request: { elementList }, result: { descriptionList } }) => {
	if (descriptionList.length !== elementList.length) {
		return [`${elementList.length} elements were asked about, and ${descriptionList.length} descriptions came back`];
	}
	const wrongIndex = descriptionList.findIndex(({ stableId }, index) => stableId !== elementList[index].stableId);
	return wrongIndex === -1
		? []
		: [`description ${wrongIndex} is of ${descriptionList[wrongIndex].stableId}, and ${elementList[wrongIndex].stableId} was asked about`];
};

// --------------------------------------------------
// findStatedLinks

const checkStatedLink = ({ link, matchBasis }) => {
	const { subjectStableId, edgeType, direction, sourcePredicate } = link;
	const isRight =
		matchBasis === 'structural'
			? edgeType !== undefined && direction !== undefined
			: edgeType === undefined && direction === undefined && sourcePredicate !== undefined;
	return isRight
		? []
		: [`the link from ${subjectStableId} does not fit matchBasis ${matchBasis}: edgeType and direction belong to structural links, sourcePredicate to the others`];
};

const findStatedLinks = ({ pluginName, request: { pairing, blockByStandardKey }, result: { statedLinkList } }) => [
	...listNotInBlock({
		stableIdList: statedLinkList.map(({ subjectStableId }) => subjectStableId),
		block: blockByStandardKey[pluginName],
	}),
	...statedLinkList.flatMap((link) => checkStatedLink({ link, matchBasis: pairing.matchBasis })),
];

// --------------------------------------------------
// resolveStatedTarget

const resolveStatedTarget = ({ request: { statedTargetList, block }, result: { targetStableIdList } }) =>
	targetStableIdList.length === statedTargetList.length
		? listNotInBlock({ stableIdList: targetStableIdList.filter((stableId) => stableId !== null), block })
		: [`${statedTargetList.length} targets were asked about, and ${targetStableIdList.length} came back`];

module.exports = { listPairings, describeAsTarget, chooseSubjects, describeElements, findStatedLinks, resolveStatedTarget };
