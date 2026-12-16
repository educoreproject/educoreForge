'use strict';

const { checkEqual, finish } = require('../../../../test/testKit');
const { checkDamages, checkEveryRuleIsTried, findRuleNames } = require('../../test/damageChecks');
const { manifestIdFor } = require('../lib/manifestId');
const { validate } = require('../manifest');
const { ruleList, firstMemberRuleList } = require('../manifest.specification.json');

const [antId, beeId, linkId, goneId] = ['a1', 'b2', 'c3', 'd4'].map((pair) => pair.repeat(32));
const ant = { schemaBlockRefId: antId, description: 'd', blockType: 'standardBase', subject: 'ant@1_base' };
const bee = { schemaBlockRefId: beeId, description: 'd', blockType: 'standardBase', subject: 'bee@1_base' };
const link = {
	schemaBlockRefId: linkId,
	description: 'd',
	blockType: 'relationship',
	subject: 'ant@1_rel_bee@1_close',
	requiredSchemaBlockRefIdList: [antId, beeId],
};

// The members get their positions, and the manifest its ID, unless a test says otherwise.
const requestWith = (orderedList, changes = {}) => {
	const memberList = orderedList.map((member, position) => ({ position, ...member }));
	return {
		manifest: {
			manifestId: manifestIdFor({ memberList }),
			name: 'three',
			description: 'd',
			recipeName: 'three',
			recipeHash: 'ef'.repeat(32),
			recipeFileName: '',
			memberList,
			...changes,
		},
	};
};

const firstOfAll = { ...ant, subject: `${firstMemberRuleList[0].standardKey}@1_base` };
const rightRequest = requestWith([ant, bee, link]);

const damageList = [
	{ ruleName: 'idMatchesMembers', request: requestWith([ant, bee, link], { manifestId: goneId }) },
	{ ruleName: 'thereIsAMember', request: requestWith([]) },
	{ ruleName: 'noBlockIsRepeated', request: requestWith([ant, bee, ant]) },
	{ ruleName: 'positionsRunFromZero', what: 'a gap', request: requestWith([ant, { ...bee, position: 2 }]) },
	{ ruleName: 'positionsRunFromZero', what: 'from one', request: requestWith([{ ...ant, position: 1 }]) },
	{ ruleName: 'requiredBlocksComeFirst', request: requestWith([ant, link, bee]) },
	{ ruleName: 'firstMemberRulesHold', request: requestWith([bee, firstOfAll]) },
	{
		ruleName: 'notBasedOnItself',
		request: requestWith([ant, bee, link], { basedOnManifestId: rightRequest.manifest.manifestId }),
	},
	{ ruleName: 'required', request: requestWith([ant], { name: undefined }) },
];

checkDamages({ validate, rightRequest, damageList });
checkEveryRuleIsTried({ ruleList, damageList });

const passes = (what, request) => checkEqual(what, findRuleNames({ validate, request }), []);
passes('a required block that is not listed', requestWith([ant, link]));
passes('a relationship that does not say what it requires', requestWith([{ ...link, requiredSchemaBlockRefIdList: undefined }, ant]));
const itsLayer = { ...firstOfAll, schemaBlockRefId: goneId, blockType: 'layer' };
passes('its layer comes later', requestWith([firstOfAll, bee, itsLayer]));
passes('the first of all is first', requestWith([firstOfAll, bee]));

checkEqual(
	'the sample of manifest.md',
	manifestIdFor({
		memberList: [{ schemaBlockRefId: 'c3f024e99846b34835441299a2f1d98c813eb381172fb1b93c98197b2e435ca7', position: 0 }],
	}),
	'71963106ea4a706abdf9d575496ed41a3352cd5aeaef572d8a002d9454b17d1c',
);

finish();
