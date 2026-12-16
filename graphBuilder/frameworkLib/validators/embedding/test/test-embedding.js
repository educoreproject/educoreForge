'use strict';

const crypto = require('crypto');
const { checkEqual, finish } = require('../../../../test/testKit');
const { checkDamages, checkEveryRuleIsTried, findRuleNames } = require('../../test/damageChecks');
const { embeddingModelVersion, embeddingDims, makeVectorBuffer } = require('../../test/madeUpThings');
const { validate, validateAddress } = require('../embedding');
const { ruleList } = require('../embedding.specification.json');

const sourceText = 'é\n';
const rightEmbedding = {
	embeddingModelVersion,
	embeddingDims,
	textHash: crypto.createHash('sha256').update(sourceText).digest('hex'),
	sourceText,
	vectorBase64: makeVectorBuffer(0.25).toString('base64'),
};
const requestWith = (changes) => ({ embedding: { ...rightEmbedding, ...changes } });

const withOneNumber = (number) => {
	const vectorBuffer = makeVectorBuffer(0.25);
	vectorBuffer.writeFloatLE(number, 4092);
	return vectorBuffer.toString('base64');
};

const damageList = [
	{
		ruleName: 'vectorHasTheRightLength',
		what: 'one too few',
		request: requestWith({ vectorBase64: makeVectorBuffer(1).subarray(4).toString('base64') }),
	},
	{
		ruleName: 'vectorHasTheRightLength',
		what: 'a byte too few',
		request: requestWith({ vectorBase64: makeVectorBuffer(1).subarray(1).toString('base64') }),
	},
	{ ruleName: 'everyNumberIsFinite', what: 'NaN', request: requestWith({ vectorBase64: withOneNumber(NaN) }) },
	{ ruleName: 'everyNumberIsFinite', what: 'infinite', request: requestWith({ vectorBase64: withOneNumber(Infinity) }) },
	{ ruleName: 'vectorIsNotAllZero', request: requestWith({ vectorBase64: makeVectorBuffer(0).toString('base64') }) },
	{ ruleName: 'textMatchesItsHash', request: requestWith({ sourceText: 'other' }) },
	{ ruleName: 'allowedValueList', request: requestWith({ embeddingDims: 512 }) },
];

checkDamages({ validate, rightRequest: requestWith({}), damageList });
checkEveryRuleIsTried({ ruleList, damageList });

const withOneZero = requestWith({ vectorBase64: withOneNumber(0) });
checkEqual('one zero is no fault', findRuleNames({ validate, request: withOneZero }), []);

const address = { embeddingModelVersion, embeddingDims, sourceText };
checkEqual('an address', findRuleNames({ validate: validateAddress, request: { address } }), []);
const withoutText = { address: { ...address, sourceText: '' } };
checkEqual('an empty text', findRuleNames({ validate: validateAddress, request: withoutText }), ['valueType']);

finish();
