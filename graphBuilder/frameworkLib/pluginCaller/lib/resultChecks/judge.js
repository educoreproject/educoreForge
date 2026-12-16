'use strict';

// What a judge promises beyond the fields of its results. Its answer itself goes to the judge answer
// validator.

const describeJudge = ({ result: { model, judgeKind, maxConcurrency } }) => [
	...(model.startsWith(`${judgeKind}#judgeConfig:`) ? [] : [`model ${model} does not begin with judgeKind ${judgeKind}`]),
	...(maxConcurrency >= 1 ? [] : [`maxConcurrency is ${maxConcurrency}`]),
];

const estimateCost = ({ result: { mostDollars } }) => (mostDollars >= 0 ? [] : [`mostDollars is ${mostDollars}`]);

module.exports = { describeJudge, estimateCost };
