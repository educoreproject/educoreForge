'use strict';

const addStatement = require('../addStatement');
const { checkEqual, finish } = require('../../../test/testKit');

const statementByKey = new Map();
checkEqual('a new one', addStatement({ statementByKey, statementKey: 'a|b', statement: { valueText: '1' } }), '');
checkEqual('the same key again', addStatement({ statementByKey, statementKey: 'a|b', statement: { valueText: '2' } }), 'the statement a|b is there twice');
checkEqual('the first one stays', [...statementByKey], [['a|b', { valueText: '1' }]]);

finish();
