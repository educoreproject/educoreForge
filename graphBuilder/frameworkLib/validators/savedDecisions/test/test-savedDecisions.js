'use strict';

const { checkEqual, checkTrue, finish } = require('../../../../test/testKit');
const { checkDamages, checkEveryRuleIsTried, findRuleNames } = require('../../test/damageChecks');
const { makeDecisionParts, makeDecisionBuffer } = require('../../test/madeUpThings');
const { writeDecisionText } = require('../lib/decisionText');
const { validate } = require('../savedDecisions');
const { ruleList } = require('../savedDecisions.specification.json');

const rightText = makeDecisionBuffer().toString();
const requestFor = (decisionText) => ({ decisionBuffer: Buffer.from(decisionText) });

// The first record has no card and the second has one.
const damageParts = (damage) => {
	const parts = makeDecisionParts();
	damage({ ...parts, none: parts.decisionRecordList[0], picked: parts.decisionRecordList[1] });
	return requestFor(writeDecisionText(parts));
};

const partsDamageList = [
	['generationAgrees', '', ({ header }) => void (header.bridgeName = 'other')],
	['recordsAreSorted', '', ({ decisionRecordList }) => void decisionRecordList.reverse()],
	[
		'recordsAreSorted',
		'a record without a card comes before one with a card',
		({ none, picked, decisionRecordList }) => decisionRecordList.splice(0, 2, picked, { ...none, subjectStableId: picked.subjectStableId }),
	],
	['predicateFollowsObject', '', ({ picked }) => void (picked.predicate = null)],
	['abstainedFollowsChoice', 'it did choose', ({ picked }) => void (picked.abstained = true)],
	['abstainedFollowsChoice', 'it chose none', ({ none }) => void (none.abstained = false)],
	['chosenCardWasOffered', '', ({ picked }) => void (picked.filteredPoolStableIdList = ['ant:class'])],
	['confidenceFollowsCategory', 'moderate', ({ picked }) => void (picked.confidence = 0.9)],
	['confidenceFollowsCategory', 'none', ({ none }) => void (none.confidence = 0.5)],
	['noEdgeIsMadeTwice', 'the record again', ({ decisionRecordList, picked }) => void decisionRecordList.push(picked)],
	[
		'noEdgeIsMadeTwice',
		'two elements used at one place',
		({ none, picked, decisionRecordList }) => {
			picked.instanceStableIdList = ['bee:here', 'bee:there'];
			decisionRecordList[0] = { ...picked, subjectStableId: none.subjectStableId, instanceStableIdList: ['bee:there'] };
		},
	],
	['fieldGroup', 'one base block is missing', ({ header }) => void delete header.hubBaseBlockRefId],
	['required', 'a field of the answer', ({ picked }) => void delete picked.judge.category],
].map(([ruleName, what, damage]) => ({ ruleName, what, request: damageParts(damage) }));

const textDamageList = [
	['threePartsInOrder', 'not JSON', rightText.slice(0, -1)],
	['threePartsInOrder', 'null', 'null'],
	['threePartsInOrder', 'a part is missing', rightText.replace(',"refusalList":[]', '')],
	['textRewritesToItself', 'a space', rightText.replace('"refusalList":[]', '"refusalList": []')],
	['textRewritesToItself', 'numbers as names, by size', rightText.replace('{"1":0.8,"10":0,"2":0.1', '{"1":0.8,"2":0.1,"10":0')],
	['textRewritesToItself', 'names', rightText.replace('"lossyEcho":false,', '').replace('{"abstained"', '{"lossyEcho":false,"abstained"')],
	['textRewritesToItself', 'the header', rightText.replace(/("hubName":"ant",)("hubVersion":"1",)/, '$2$1')],
].map(([ruleName, what, decisionText]) => {
	checkTrue(`${what}: the text did change`, decisionText !== rightText);
	return { ruleName, what, request: requestFor(decisionText) };
});

const notUtf8 = Buffer.from(rightText.replace('it says so', 'it says s~'));
notUtf8[notUtf8.indexOf('~')] = 0xff;

const damageList = [
	...textDamageList,
	{ ruleName: 'threePartsInOrder', what: 'not UTF-8', request: { decisionBuffer: notUtf8 } },
	...partsDamageList,
];
checkDamages({ validate, rightRequest: requestFor(rightText), damageList });

// checkFields finds a broken group under the name fieldGroup.
const ownRuleList = ruleList.filter(({ ruleName }) => ruleName !== 'fieldGroupsAreWhole');
checkEveryRuleIsTried({ ruleList: ownRuleList, damageList });

const atTwoPlaces = damageParts(({ picked }) => void (picked.instanceStableIdList = ['bee:here', 'bee:there']));
checkEqual('used at two places', findRuleNames({ validate, request: atTwoPlaces }), []);

finish();
