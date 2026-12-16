'use strict';

const { choosePairings, nameForPeople } = require('../choosePairings');
const { checkEqual, checkIncludes, finish } = require('../../test/testKit');

const judged = {
	pairingName: 'antBee',
	targetStandardKey: 'bee',
	matchBasis: 'derived',
	judgeName: 'owl',
	questionFormName: 'long',
	discriminator: '',
};
const stated = { pairingName: 'antBeeStated', targetStandardKey: 'bee', matchBasis: 'declared', discriminator: '' };
const toCat = { ...stated, pairingName: 'antCat', targetStandardKey: 'cat' };
const pairingList = [judged, stated, toCat];
const choose = (request) => choosePairings({ pairingList, source: 'ant', target: 'bee', ...request });

checkEqual('all that have the target, as they are', choose({}), { fault: '', pairingList: [judged, stated] });
checkEqual('a target it has no bridge to', choose({ target: 'dog' }).fault, 'ant lists no bridge to dog');

const otherJudge = { judgeName: 'crow', discriminator: 'crow' };
checkEqual('another judge: only the judged one, with its own wording', choose(otherJudge), {
	fault: '',
	pairingList: [{ ...judged, nameForPeople: 'antBee~crow', judgeName: 'crow', discriminator: 'crow' }],
});
checkEqual('its name for people', [judged, choose(otherJudge).pairingList[0]].map(nameForPeople), ['antBee', 'antBee~crow']);
const [reworded] = choose({ questionFormName: 'short', discriminator: 'short' }).pairingList;
checkEqual('another wording, with its own judge', [reworded.judgeName, reworded.questionFormName], ['owl', 'short']);
checkEqual(
	'nothing here is judged',
	choose({ target: 'cat', ...otherJudge }).fault,
	'no judge decides the links of ant to cat',
);

const faultOf = (request) => choose(request).fault;
checkIncludes('another judge and no discriminator', faultOf({ judgeName: 'crow' }), 'named, and no discriminator');
checkIncludes('a discriminator alone', faultOf({ discriminator: 'crow' }), 'the discriminator crow is named, and no other');
const withOwnName = (discriminator) => [{ ...judged, discriminator }];
const longFault = faultOf({ pairingList: withOwnName('thirteenChars'), judgeName: 'crow', discriminator: 'a'.repeat(20) });
checkIncludes('33 characters with its own', longFault, 'the discriminator of antBee would be thirteenCharsAaaa');
checkEqual(
	'32 characters',
	faultOf({ pairingList: withOwnName('thirteenChars'), judgeName: 'crow', discriminator: 'a'.repeat(19) }),
	'',
);
checkIncludes(
	'one that the standard uses itself',
	faultOf({ pairingList: [judged, { ...stated, discriminator: 'crow' }], ...otherJudge }),
	'would be crow',
);

const twoJudgedList = [
	{ ...judged, discriminator: 'legs' },
	{ ...judged, discriminator: 'wings' },
];
checkEqual(
	'two judged ones stay apart',
	choose({ pairingList: twoJudgedList, ...otherJudge }).pairingList.map(({ discriminator }) => discriminator),
	['legsCrow', 'wingsCrow'],
);

finish();
