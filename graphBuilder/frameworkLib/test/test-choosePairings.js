'use strict';

const { choosePairings, nameForPeople } = require('../choosePairings');
const { checkEqual, finish } = require('../../test/testKit');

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
