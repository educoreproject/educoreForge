'use strict';

// Makes describeComparison from a promotion plugin's facts. The two methods that read statements have
// no empty answer: without one, pluginCaller names it when it loads the plugin.
//
//     completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements })

const completePromotion = ({ comparisonFacts, ...methods }) => ({
	...(comparisonFacts && { describeComparison: (request, callback) => callback('', comparisonFacts) }),
	...methods,
});

module.exports = completePromotion;
