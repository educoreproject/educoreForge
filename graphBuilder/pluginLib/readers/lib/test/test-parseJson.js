'use strict';

const { parseJson } = require('../parseJson');
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');

const checkAccepted = (what, jsonText) =>
	checkEqual(what, parseJson({ jsonText }), { err: '', document: JSON.parse(jsonText) });
const checkRefused = (what, jsonText, expectedErr) => checkEqual(what, parseJson({ jsonText }), { err: expectedErr });

checkAccepted('an object', '{ "a": [1, null], "b": { "c": true } }');
checkAccepted('not an object', '"a"');
checkAccepted('the same name in two objects', '[{ "a": 1 }, { "a": { "a": 2 } }]');
checkAccepted('a value that equals a name', '{ "a": "b", "b": "a" }');
checkAccepted('what only looks like names', JSON.stringify({ a: '"a": 1, "a": 2', b: '{', c: '}', d: '\\' }));
checkAccepted('names that differ in case', '{ "a": 1, "A": 2 }');
checkAccepted('a name like one of an object of JavaScript', '{ "constructor": 1, "toString": 2 }');
checkEqual('a very long value', parseJson({ jsonText: `{ "a": "${'x\\n'.repeat(5000000)}" }` }).err, '');

checkRefused('twice', '{\n"a": 1,\n"a": 2 }', 'line 3: the name "a" stands twice in one object');
checkRefused('after an inner object', '{ "a": { "b": 1 }, "b": 2, "a" : 3 }', 'line 1: the name "a" stands twice in one object');
checkRefused('inside a list', '[[{ "": 1, "": 1 }]]', 'line 1: the name "" stands twice in one object');
checkRefused('written in two ways', '{ "a/b": 1, "a\\/\\u0062": 2 }', 'line 1: the name "a/b" stands twice in one object');
checkRefused('after a value with quotes in it', '{ "a": "\\"}\\\\", "a": 2 }', 'line 1: the name "a" stands twice in one object');
checkIncludes('not JSON', parseJson({ jsonText: '{ "a": ' }).err, 'Unexpected end');

finish();
