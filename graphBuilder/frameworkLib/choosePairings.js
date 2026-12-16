'use strict';

// Which of a source's pairings a bridge is made from. As a rule, every one that has this target.
//
// A judge or a wording named by the caller stands in for the pairing's own. Then only the pairings
// that a judge decides are meant, and the discriminator keeps their links apart from the ones that
// the standard's own judge chose. The pairing keeps its name, by which its standard knows it. The
// discriminator is added only where people read it.

const changePairing = ({ pairing, judgeName, questionFormName, discriminator }) => {
	const own = pairing.discriminator;
	return {
		...pairing,
		nameForPeople: `${pairing.pairingName}~${discriminator}`,
		judgeName: judgeName || pairing.judgeName,
		questionFormName: questionFormName || pairing.questionFormName,
		discriminator: own ? `${own}${discriminator[0].toUpperCase()}${discriminator.slice(1)}` : discriminator,
	};
};

// --------------------------------------------------
// WHAT IS WRONG WITH A CHANGE
// The discriminator is the end of a block's name. Without a new one, the links of another judge would
// stand under the name of the standard's own.

const discriminatorPattern = /^[a-z][A-Za-z0-9]{0,31}$/;

const findRequestFault = ({ judgeName, questionFormName, discriminator }) => {
	const isChanged = Boolean(judgeName || questionFormName);
	if (isChanged && !discriminator) {
		return 'another judge or wording is named, and no discriminator';
	}
	return !isChanged && discriminator
		? `the discriminator ${discriminator} is named, and no other judge or wording`
		: '';
};

const findNameFault = ({ wantedList, changedList }) => {
	const ownNameList = wantedList.map(({ discriminator }) => discriminator);
	const wrongList = changedList.filter(
		({ discriminator }) => !discriminatorPattern.test(discriminator) || ownNameList.includes(discriminator),
	);
	return wrongList
		.map(
			({ pairingName, discriminator }) =>
				`the discriminator of ${pairingName} would be ${discriminator}. It must have 1 to 32 letters and digits, with a small letter first, and not be one the standard uses itself`,
		)
		.join('; ');
};

// --------------------------------------------------
// WHAT IS CHOSEN

const nameForPeople = (pairing) => pairing.nameForPeople || pairing.pairingName;

// choosePairings({ pairingList, source, target, judgeName, questionFormName, discriminator })
//     -> { fault, pairingList }
const choosePairings = ({ pairingList, source, target, judgeName, questionFormName, discriminator }) => {
	const requestFault = findRequestFault({ judgeName, questionFormName, discriminator });
	if (requestFault) {
		return { fault: `${source} to ${target}: ${requestFault}`, pairingList: [] };
	}
	const wantedList = pairingList.filter(({ targetStandardKey }) => targetStandardKey === target);
	if (wantedList.length === 0) {
		return { fault: `${source} lists no bridge to ${target}`, pairingList: [] };
	}
	if (!discriminator) {
		return { fault: '', pairingList: wantedList };
	}
	const judgedList = wantedList.filter(({ matchBasis }) => matchBasis === 'derived');
	if (judgedList.length === 0) {
		return { fault: `no judge decides the links of ${source} to ${target}`, pairingList: [] };
	}
	const changedList = judgedList.map((pairing) =>
		changePairing({ pairing, judgeName, questionFormName, discriminator }),
	);
	return { fault: findNameFault({ wantedList, changedList }), pairingList: changedList };
};

module.exports = { choosePairings, nameForPeople };
