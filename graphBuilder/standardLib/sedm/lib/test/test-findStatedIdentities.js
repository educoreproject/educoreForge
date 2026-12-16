'use strict';

const { findStatedIdentities } = require('../findStatedIdentities');
const { checkEqual, finish } = require('../../../../test/testKit');

const find = (...globalIdTextList) =>
	findStatedIdentities({
		elementList: globalIdTextList.map((globalIdText, index) => ({ stableId: `e${index}`, propertyByName: { globalIdText } })),
	});

checkEqual('one stated, one that CEDS lacks, one without', find('000033', 'Proposed', undefined), {
	err: '',
	statedLinkList: [
		{
			subjectStableId: 'e0',
			statedTarget: 'ceds:P000033',
			sourcePredicate: 'owl:sameAs',
			foundAt: 'identifierCurieChannel:e0',
		},
	],
});
checkEqual('what nobody can read', find('000033', '33').err, 'e1: the global ID "33" isn\'t six digits');

finish();
