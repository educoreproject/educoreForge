'use strict';

const { versionSegmentByRule, isRightSegment } = require('./cardName');
const { rangeRuleByName } = require('./rangeRules');
const { domainRuleByName } = require('./domainRules');
const { tierList: everyTier } = require('./cardWords.json');

// What is wrong with the hub's facts themselves, before any card is made.
const findHubFaults = ({ hubFacts, hubVersion, standardFacts }) => {
	const { hubName, tierList, rangeAddressing, domainAddressing, hubVersionSegment } = hubFacts;
	const ruleFaultList = [
		['rangeAddressing', rangeAddressing, rangeRuleByName],
		['domainAddressing', domainAddressing, domainRuleByName],
		['hubVersionSegment', hubVersionSegment, versionSegmentByRule],
	]
		.filter(([, ruleName, ruleByName]) => !Object.hasOwn(ruleByName, ruleName))
		.map(([fieldName, ruleName, ruleByName]) => `${fieldName} is ${ruleName}. There are: ${Object.keys(ruleByName).join(', ')}`);

	return [
		...ruleFaultList,
		...(hubName === standardFacts.standardSource ? [] : [`hubName is ${hubName}, but the standard's nodes are ${standardFacts.standardSource}`]),
		...everyTier.filter((tier) => !tierList.includes(tier)).map((tier) => `tierList has no ${tier}: every hub has all three kinds of card`),
		...(ruleFaultList.length > 0 || isRightSegment(versionSegmentByRule[hubVersionSegment](hubVersion))
			? []
			: [`the version ${JSON.stringify(hubVersion)} can't stand in a card's address`]),
	];
};

module.exports = { findHubFaults };
