'use strict';

const { termKindList, edgeRuleList, oddReferenceRuleList, forwardStatementByInverse, valueKindByStatementName } = require('./vocabularyRules.json');

const roleByEntryType = Object.fromEntries(termKindList.map(({ entryType, role }) => [entryType, role]));
const ruleList = [...edgeRuleList, ...oddReferenceRuleList];

// Finds the references between two terms of the vocabulary that would otherwise be lost without a word.
const findReferenceFaults = ({ nativeEntryList }) => {
	const entryByTermId = new Map(nativeEntryList.map((entry) => [entry['@id'], entry]));

	const findFault = ({ entry, statementName, target }) => {
		const reference = `${entry['@id']} ${statementName} ${target['@id']}`;
		const forwardStatementName = forwardStatementByInverse[statementName];
		if (forwardStatementName) {
			return (target[forwardStatementName] || []).includes(entry['@id'])
				? ''
				: `${reference}: ${target['@id']} doesn't say so with ${forwardStatementName}`;
		}
		const role = roleByEntryType[entry['@type']];
		const targetRole = roleByEntryType[target['@type']];
		return ruleList.some((rule) => rule.statementName === statementName && rule.role === role && rule.targetRole === targetRole)
			? ''
			: `${reference}: no rule for a ${role} that refers so to a ${targetRole}`;
	};

	return nativeEntryList.flatMap((entry) =>
		Object.keys(entry)
			.filter((statementName) => valueKindByStatementName[statementName] === 'referenceList')
			.flatMap((statementName) =>
				entry[statementName]
					.filter((targetId) => entryByTermId.has(targetId))
					.map((targetId) => findFault({ entry, statementName, target: entryByTermId.get(targetId) }))
			)
			.filter((fault) => fault !== '')
	);
};

module.exports = { findReferenceFaults };
