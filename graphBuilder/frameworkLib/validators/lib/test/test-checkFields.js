'use strict';

const { checkFields } = require('../checkFields');
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');

const ruleNamesFor = (fieldList, value) => checkFields({ fieldList, value }).map(({ ruleName }) => ruleName);

// --------------------------------------------------
// ONE ROW FOR EACH VALUE TYPE: right values, then wrong ones

const typeTable = [
	['string', ['a'], ['', 7, null, ['a']]],
	['wholeNumber', [0, -3], [1.5, '1', null, Infinity]],
	['number', [1.5, 0], [NaN, Infinity, '1']],
	['boolean', [true, false], ['true', 0]],
	['null', [null], ['', 0]],
	['object', [{}, new Map()], [[], null, 'a']],
	['list', [[], [1]], [{}, 'a']],
	['stringList', [[], ['a']], [['a', 1], [''], 'a']],
	['objectList', [[], [{}]], [[{}, 1], [null], {}]],
	['stringOrNull', ['a', null], ['', 1]],
	['numberOrNull', [1, null], ['1', NaN]],
	['objectOrNull', [{}, null], [[], 'a']],
	['propertyObject', [{}, { a: ['', 1, true], b: [] }], [{ a: 'x' }, { a: [null] }, { a: [['x']] }, []]],
	['any', [1, null, 'a', [], ''], []],
];

typeTable.forEach(([valueType, rightList, wrongList]) => {
	const fieldList = [{ fieldName: 'thing', valueType, required: true }];
	rightList.forEach((value) =>
		checkEqual(`${valueType} right ${JSON.stringify(value)}`, ruleNamesFor(fieldList, { thing: value }), []),
	);
	wrongList.forEach((value) =>
		checkEqual(`${valueType} wrong ${JSON.stringify(value)}`, ruleNamesFor(fieldList, { thing: value }), ['valueType']),
	);
});

// --------------------------------------------------
// ONE ROW FOR EACH THING AN ENTRY MAY SAY: the entries, a right value, a wrong one, the rule it breaks

const text = (fieldName, more = {}) => ({ fieldName, valueType: 'string', ...more });

const entryTable = [
	[[text('a', { required: true })], { a: 'x' }, {}, 'required'],
	[[text('a')], {}, { b: 1 }, 'noUnknownField'],
	[[text('a', { allowedValueList: ['x', 'y'] })], { a: 'y' }, { a: 'z' }, 'allowedValueList'],
	[[text('a', { allowedValueList: ['', 'y'] })], { a: '' }, { a: 'z' }, 'allowedValueList'],
	[[text('a', { pattern: '^x+$' })], { a: 'xx' }, { a: 'xy' }, 'pattern'],
	[[text('a', { pattern: '^x*$' })], { a: '' }, { a: 'y' }, 'pattern'],
	[[{ fieldName: 'a', valueType: 'stringOrNull', pattern: '^x$' }], { a: null }, { a: 'y' }, 'pattern'],
	[[{ fieldName: 'a', valueType: 'stringOrNull', allowedValueList: ['x', null] }], { a: null }, { a: 'y' }, 'allowedValueList'],
	[[{ fieldName: 'a', valueType: 'stringList', memberPattern: '^x$' }], { a: ['x'] }, { a: ['x', 'y', 'y'] }, 'memberPattern'],
	[[text('a'), text('b', { sameAsFieldName: 'a' })], { a: 'x', b: 'x' }, { a: 'x', b: 'y' }, 'sameAsFieldName'],
	[[text('a'), text('b', { requiredWithFieldName: 'a' })], {}, { a: 'x' }, 'requiredWithFieldName'],
	[[text('a', { fieldGroup: 'g' }), text('b', { fieldGroup: 'g' })], { a: 'x', b: 'x' }, { b: 'x' }, 'fieldGroup'],
	[[{ fieldName: 'a', valueType: 'object', fieldList: [text('b', { required: true })] }], { a: { b: 'x' } }, { a: {} }, 'required'],
];

entryTable.forEach(([fieldList, rightValue, wrongValue, ruleName]) => {
	checkEqual(`${ruleName} right`, ruleNamesFor(fieldList, rightValue), []);
	checkEqual(`${ruleName} wrong`, ruleNamesFor(fieldList, wrongValue), [ruleName]);
});

// --------------------------------------------------
// RECORDS OF SEVERAL CLASSIFICATIONS

const recordFieldList = [
	{ fieldName: 'classification', valueType: 'string', onClassificationList: ['judged', 'orphan'], requiredThere: true, allowedValueList: ['judged', 'orphan'] },
	{ fieldName: 'reason', valueType: 'string', onClassificationList: ['orphan'], requiredThere: true },
	{ fieldName: 'note', valueType: 'string', onClassificationList: ['judged'], requiredThere: false },
];
checkEqual('an orphan with a reason', ruleNamesFor(recordFieldList, { classification: 'orphan', reason: 'x' }), []);
checkEqual('an orphan without one', ruleNamesFor(recordFieldList, { classification: 'orphan' }), ['requiredThere']);
checkEqual('a judged record needs no note', ruleNamesFor(recordFieldList, { classification: 'judged' }), []);
checkEqual('a reason on a judged record', ruleNamesFor(recordFieldList, { classification: 'judged', reason: 'x' }), ['onClassificationList']);
checkEqual('an unknown classification is one problem', ruleNamesFor(recordFieldList, { classification: 'x', reason: 'x' }), ['allowedValueList']);

// --------------------------------------------------
// WHERE IT IS, AND HOW IT IS SAID

const pairFieldList = [{ fieldName: 'pairList', valueType: 'objectList', required: true, fieldList: [text('source', { required: true })] }];
checkEqual('the place inside a list', checkFields({ fieldList: pairFieldList, value: { pairList: [{ source: 'x' }, {}] } }), [
	{ ruleName: 'required', message: 'source is missing', where: 'pairList[1].source', count: 1 },
]);
checkEqual(
	'wrong members are counted once, at the first',
	checkFields({ fieldList: entryTable[8][0], value: { a: ['x', 'y', 'y'] } }).map(({ where, count }) => ({ where, count })),
	[{ where: 'a[1]', count: 2 }],
);

const problemsIn = (valueType, thing) =>
	checkFields({ fieldList: [{ fieldName: 'thing', valueType }], value: { thing } }).map(({ message, count }) => [message, count]);
checkEqual('a wrong property is named', problemsIn('propertyObject', { name: ['x'], depth: null, path: [null] }), [
	['thing.depth is null, and must be a list of text, numbers or true and false', 2],
]);
checkEqual('a wrong member is named', problemsIn('stringList', ['a', 7, '']), [
	['thing[1] is 7, and must be text that is not empty', 2],
]);
checkEqual(
	'200,000 faults are all counted',
	checkFields({
		fieldList: [{ fieldName: 'thing', valueType: 'objectList', fieldList: [{ fieldName: 'name', valueType: 'string', required: true }] }],
		value: { thing: Array.from({ length: 200000 }, () => ({})) },
	}).length,
	200000,
);
checkEqual('not an object', ruleNamesFor([], null), ['valueType']);
checkIncludes('long text is cut', checkFields({ fieldList: [text('a', { pattern: '^x$' })], value: { a: 'y'.repeat(500) } })[0].message, 'y…, and must fit');

finish();
