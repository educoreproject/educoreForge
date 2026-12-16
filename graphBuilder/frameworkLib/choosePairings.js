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

const nameForPeople = (pairing) => pairing.nameForPeople || pairing.pairingName;

// choosePairings({ pairingList, source, target, judgeName, questionFormName, discriminator })
//     -> { fault, pairingList }
const choosePairings = ({ pairingList, source, target, judgeName, questionFormName, discriminator }) => {
	const wantedList = pairingList.filter(({ targetStandardKey }) => targetStandardKey === target);
	if (wantedList.length === 0) {
		return { fault: `${source} lists no bridge to ${target}`, pairingList: [] };
	}
	if (!judgeName && !questionFormName) {
		return { fault: '', pairingList: wantedList };
	}
	const judgedList = wantedList.filter(({ matchBasis }) => matchBasis === 'derived');
	return {
		fault: judgedList.length > 0 ? '' : `no judge decides the links of ${source} to ${target}`,
		pairingList: judgedList.map((pairing) =>
			changePairing({ pairing, judgeName, questionFormName, discriminator }),
		),
	};
};

module.exports = { choosePairings, nameForPeople };
