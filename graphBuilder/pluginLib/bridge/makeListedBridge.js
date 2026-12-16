'use strict';

// A bridge plugin's six methods, made from the standard's bridgeFacts.json.
//
// A standard that needs code of its own gives it in changes (whole methods) or computeFieldByName
// (a shown field that isn't a property of the element).

const readNodes = require('./readNodes');
const describeSubjects = require('./describeSubjects');
const describeCards = require('./describeCards');

// What the rest of a pairing's facts say is the plugin's own business.
const publicFieldNameList = [
	'pairingName',
	'targetStandardKey',
	'discriminator',
	'matchBasis',
	'hiddenNameList',
	'searchName',
	'searchSettings',
	'questionFormName',
	'judgeName',
	'guidanceList',
	'subjectLabel',
	'provenanceSource',
];

// Where no judge is asked there is nothing to hide, and the facts don't say so.
const showPairing = (pairingFacts) => ({
	...(pairingFacts.matchBasis !== 'derived' && { hiddenNameList: [] }),
	...Object.fromEntries(
		publicFieldNameList
			.filter((fieldName) => pairingFacts[fieldName] !== undefined)
			.map((fieldName) => [fieldName, pairingFacts[fieldName]]),
	),
});

const makeListedBridge = ({
	bridgeFacts,
	subjectIdListByFileName,
	computeFieldByName = {},
	changes,
}) => {
	const findPairingFacts = ({ pairingName }) =>
		bridgeFacts.pairingList.find((pairingFacts) => pairingFacts.pairingName === pairingName);

	const listPairings = (request, callback) => {
		callback('', { pairingList: bridgeFacts.pairingList.map(showPairing) });
	};

	const describeAsTarget = (request, callback) => {
		const { candidateNoun, forbiddenPatternList } = bridgeFacts;
		callback('', { candidateNoun, forbiddenPatternList });
	};

	const chooseSubjects = ({ pairing, sourceBlock }, callback) => {
		const { subjectLabel, subjectListFile } = findPairingFacts(pairing);
		const stableIdList = subjectListFile
			? subjectIdListByFileName[subjectListFile]
			: readNodes({ block: sourceBlock, label: subjectLabel }).nodeList.map(({ stableId }) => stableId);

		callback('', {
			subjectList: stableIdList.map((stableId) => ({
				stableId,
				contextName: null,
				instanceStableIdList: null,
			})),
		});
	};

	const describeElements = ({ pairing, side, elementList, block }, callback) => {
		if (side === 'candidate') {
			callback('', describeCards({ elementList, block, ...bridgeFacts.cardFacts }));
			return;
		}
		const { shownFieldNameList } = findPairingFacts(pairing);
		callback('', describeSubjects({ elementList, block, shownFieldNameList, computeFieldByName }));
	};

	// Only code can read what a source states. Without it, no pairing may claim that it does.
	const findStatedLinks = ({ pairing }, callback) => {
		callback(`${pairing.pairingName} is ${pairing.matchBasis}, but its bridge.js has no findStatedLinks`);
	};

	const resolveStatedTarget = ({ statedTargetList, block }, callback) => {
		callback('', {
			targetStableIdList: statedTargetList.map((statedTarget) =>
				block.nodeByStableId.has(statedTarget) ? statedTarget : null,
			),
		});
	};

	return {
		listPairings,
		describeAsTarget,
		chooseSubjects,
		describeElements,
		findStatedLinks,
		resolveStatedTarget,
		...changes,
	};
};

module.exports = makeListedBridge;
