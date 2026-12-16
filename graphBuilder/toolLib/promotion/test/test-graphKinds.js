'use strict';

const { findRequestFault, mayTearDown } = require('../lib/graphKinds');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const faultOf = (graphName, newGraphName, replacesGraphName) =>
	findRequestFault({ graphName, newGraphName, replacesGraphName });

checkEqual('scratch to gold under evaluation', faultOf('DEV_a', 'GOLD_EVAL_b', 'GOLD_a'), '');
checkEqual('and that to gold', faultOf('GOLD_EVAL_b', 'GOLD_b', 'none'), '');
checkEqual('scratch to demo needs no old gold', faultOf('DEV_a', 'DEMO_b'), '');
checkIncludes('scratch to gold', faultOf('DEV_a', 'GOLD_b', 'none'), 'gold is made from goldEval');
checkIncludes('demo to gold under evaluation', faultOf('DEMO_a', 'GOLD_EVAL_b', 'none'), 'made from scratch');
checkIncludes('to scratch', faultOf('DEMO_a', 'DEV_b'), 'nothing but a replay');
checkIncludes('a name of no kind', faultOf('DEV_a', 'OTHER_b'), 'OTHER_b is of no known kind');
checkIncludes('from a name of no kind', faultOf('OTHER_a', 'DEMO_b'), 'OTHER_a is of no known kind');
checkIncludes('a gold that follows nothing', faultOf('DEV_a', 'GOLD_EVAL_b'), 'replacesGraphName is missing');
checkIncludes('a name that is a path', faultOf('DEV_a', 'DEMO_../b'), 'is no name for a graph');
checkIncludes('an old gold that is a path', faultOf('DEV_a', 'GOLD_EVAL_b', '../b'), 'is no name for a graph');

checkIncludes(
	'something left out of nothing',
	findRequestFault({ graphName: 'DEV_a', newGraphName: 'GOLD_EVAL_b', replacesGraphName: 'none', leftOutList: ['x'] }),
	'needs an old gold'
);

const answerFor = (graphName) => {
	let answer;
	mayTearDown({ graphName }, (err, result) => {
		answer = result;
	});
	return answer;
};
checkEqual('a scratch graph goes', answerFor('DEV_a'), { allowed: true, reason: '' });
checkEqual('a demo goes', answerFor('DEMO_a').allowed, true);
checkEqual('a gold stays', answerFor('GOLD_a').allowed, false);
checkIncludes('and one under evaluation', answerFor('GOLD_EVAL_a').reason, 'GOLD_EVAL_ is never torn down');
checkEqual('a name of no kind stays', answerFor('neoBrain').allowed, false);
checkIncludes('and says why', answerFor('neoBrain').reason, 'starts with none of');

finish();
