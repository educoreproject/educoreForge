'use strict';

const { checkEqual, finish } = require('../../../../test/testKit');
const { checkDamages, checkEveryRuleIsTried, findRuleNames } = require('../../test/damageChecks');
const { validate } = require('../recipe');
const { ruleList } = require('../recipe.specification.json');

const antToBee = { source: 'ant', target: 'bee' };
const byOwl = { ...antToBee, judgeName: 'owl', questionFormName: 'short', discriminator: 'owl' };
const requestWith = (changes) => ({
	recipe: { recipeName: 'toy', description: 'd', standardList: ['ant', 'bee'], bridgeList: [antToBee], ...changes },
});

const damageList = [
	{ ruleName: 'noUnknownField', request: requestWith({ colour: 'red' }) },
	{ ruleName: 'somethingIsAsked', request: requestWith({ standardList: [], bridgeList: [] }) },
	{ ruleName: 'noStandardIsRepeated', request: requestWith({ standardList: ['ant', 'bee', 'ant'] }) },
	{ ruleName: 'bridgeJoinsTwoStandards', request: requestWith({ bridgeList: [{ source: 'ant', target: 'ant' }] }) },
	{ ruleName: 'noBridgeIsRepeated', request: requestWith({ bridgeList: [antToBee, { ...antToBee }] }) },
	{ ruleName: 'noBridgeIsRepeated', what: 'one judge twice', request: requestWith({ bridgeList: [byOwl, { ...byOwl }] }) },
	{ ruleName: 'anotherJudgeHasADiscriminator', request: requestWith({ bridgeList: [{ ...antToBee, judgeName: 'owl' }] }) },
	{
		ruleName: 'anotherJudgeHasADiscriminator',
		what: 'a discriminator alone',
		request: requestWith({ bridgeList: [{ ...antToBee, discriminator: 'owl' }] }),
	},
	{ ruleName: 'bridgedStandardsAreSupplied', request: requestWith({ standardList: ['ant'] }) },
];

checkDamages({ validate, rightRequest: requestWith({}), damageList });
checkEveryRuleIsTried({ ruleList, damageList });

const startedFromAnother = requestWith({ startFromManifestId: 'abcdef01', standardList: ['ant'] });
checkEqual('the starting manifest may supply it', findRuleNames({ validate, request: startedFromAnother }), []);

const bothWays = requestWith({ bridgeList: [antToBee, { source: 'bee', target: 'ant' }] });
checkEqual('both ways are two bridges', findRuleNames({ validate, request: bothWays }), []);

const twoJudges = requestWith({ bridgeList: [antToBee, byOwl] });
checkEqual('and so are two judges', findRuleNames({ validate, request: twoJudges }), []);

finish();
