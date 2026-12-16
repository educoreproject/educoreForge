'use strict';

const makeSpendGuard = require('../spendGuard');
const { checkEqual, finish } = require('../../../test/testKit');

const { reserve, settle, getTotals, describeSpending } = makeSpendGuard({ spendLimit: 1 });

checkEqual('nothing spent, nothing to say', describeSpending(), '');
checkEqual('within the limit', reserve({ mostDollars: 0.6 }), true);
checkEqual('not while the first is held', reserve({ mostDollars: 0.6 }), false);
settle({ mostDollars: 0.6, dollars: 0.1 });
checkEqual('now there is room', reserve({ mostDollars: 0.6 }), true);
checkEqual('what was spent', describeSpending(), 'This run spent $0.1000 of its $1. Every good answer it paid for is saved');
checkEqual('the totals', getTotals(), { spendLimit: 1, spentDollars: 0.1, heldDollars: 0.6 });

const closed = makeSpendGuard({ spendLimit: 0 });
checkEqual('nothing may be spent', closed.reserve({ mostDollars: 0.000001 }), false);
checkEqual('what is free may be had', closed.reserve({ mostDollars: 0 }), true);

finish();
