'use strict';

const { makeTermOrigin, prefixOf } = require('./termOrigin');
const {
	languageTag,
	termKindList,
	nameStatementNameList,
	descriptionStatementNameList,
	extraDescriptionList,
	statusRule,
	usageNoteStatementName,
	changeHistoryStatementName,
	datatypeRule,
	edgeRuleList,
	oddReferenceRuleList,
	valueKindByStatementName,
} = require('./vocabularyRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const roleByEntryType = Object.fromEntries(termKindList.map(({ entryType, role }) => [entryType, role]));
const ownerRuleByRole = Object.fromEntries(
	edgeRuleList.filter(({ direction }) => direction === 'fromTarget').map((edgeRule) => [edgeRule.role, edgeRule])
);

const textOf = ({ entry, statementName }) => entry[statementName] && entry[statementName][languageTag];
const firstTextOf = ({ entry, statementNameList }) =>
	statementNameList.map((statementName) => textOf({ entry, statementName })).find(Boolean);

const nameOf = (entry) => firstTextOf({ entry, statementNameList: nameStatementNameList });

const isDatatype = (termId) =>
	datatypeRule.prefixList.includes(prefixOf(termId)) || datatypeRule.termIdList.includes(termId);

// A list goes on a node as JSON text, or not at all.
const asJsonText = (propertyName, list) => (list.length > 0 ? { [propertyName]: JSON.stringify(list) } : {});

// What one entry says, sorted by what becomes of it.
const moduleFunction =
	({ moduleName } = {}) =>
	({ vocabularyProfile, nativeEntryList }) => {
		const { isNative, isCorrespondence } = makeTermOrigin(vocabularyProfile);
		const entryByTermId = new Map(nativeEntryList.map((entry) => [entry['@id'], entry]));
		const roleOf = (termId) => entryByTermId.has(termId) && roleByEntryType[entryByTermId.get(termId)['@type']];

		// --------------------------------------------------
		// REFERENCES

		const listReferences = (entry) =>
			Object.keys(entry)
				.filter((statementName) => valueKindByStatementName[statementName] === 'referenceList')
				.flatMap((statementName) => entry[statementName].map((targetId) => ({ statementName, targetId })));

		const targetsOf = ({ entry, rule }) =>
			[...new Set(entry[rule.statementName] || [])].filter((targetId) => roleOf(targetId) === rule.targetRole);

		const referencesUnder = ({ entry, ruleList }) =>
			ruleList
				.filter((rule) => rule.role === roleByEntryType[entry['@type']])
				.flatMap((rule) => targetsOf({ entry, rule }).map((targetId) => ({ rule, targetId })));

		// A term this vocabulary should define and doesn't is kept like a foreign one.
		const isUndefinedHere = (targetId) => !isNative(targetId) || !entryByTermId.has(targetId);

		const keptReferences = (entry) => {
			const referenceList = listReferences(entry);
			const correspondenceList = referenceList.filter(({ targetId }) => isCorrespondence(targetId));
			const outsideList = referenceList.filter(({ targetId }) => !isCorrespondence(targetId) && isUndefinedHere(targetId));
			const oddList = referencesUnder({ entry, ruleList: oddReferenceRuleList });
			return {
				...asJsonText('crossRefs', outsideList.map(({ statementName, targetId }) => ({ raw: targetId, locator: statementName }))),
				...asJsonText(
					'declaredCorrespondenceList',
					correspondenceList.map(({ statementName, targetId }) => ({ predicate: statementName, target: targetId }))
				),
				...asJsonText(
					'nativeDeclarationAnomalyList',
					oddList.map(({ rule, targetId }) => ({ predicate: rule.statementName, target: targetId }))
				),
			};
		};

		// --------------------------------------------------
		// TEXTS

		const keptTexts = ({ entry, description }) => {
			const extraTextList = extraDescriptionList
				.map(({ statementName, propertyName }) => [propertyName, textOf({ entry, statementName })])
				.filter(([, text]) => text !== undefined && text !== description);
			const status = entry[statusRule.statementName];
			const usageNote = textOf({ entry, statementName: usageNoteStatementName });
			const changeHistoryUrl = entry[changeHistoryStatementName];
			return {
				...Object.fromEntries(extraTextList),
				...(status !== undefined && { status: status.replace(new RegExp(`^${statusRule.removedPrefix}`), '') }),
				...(usageNote && { usageNote }),
				...(changeHistoryUrl !== undefined && { changeHistoryUrl }),
			};
		};

		const propertyFacts = (entry) => {
			const rangeDatatypeList = [...new Set((entry[datatypeRule.statementName] || []).filter(isDatatype))];
			const { statementName, targetRole } = ownerRuleByRole.DmeProperty;
			return {
				domainCount: (entry[statementName] || []).filter((targetId) => roleOf(targetId) === targetRole).length,
				...(rangeDatatypeList.length > 0 && { rangeDatatypeList }),
			};
		};

		// --------------------------------------------------
		// THE TERM

		// isOwnedKind: a term of this kind belongs to another, so its path starts with the owner's name, or the standard's.
		const readTerm = (entry) => {
			const role = roleByEntryType[entry['@type']];
			const ownerRule = ownerRuleByRole[role];
			const [ownerId] = ownerRule ? targetsOf({ entry, rule: ownerRule }) : [];
			const description = firstTextOf({ entry, statementNameList: descriptionStatementNameList });
			return {
				termId: entry['@id'],
				role,
				name: nameOf(entry),
				description,
				isOwnedKind: Boolean(ownerRule),
				ownerId,
				ownerName: ownerId && nameOf(entryByTermId.get(ownerId)),
				carriedProperties: {
					...(role === 'DmeProperty' && propertyFacts(entry)),
					...keptTexts({ entry, description }),
					...keptReferences(entry),
				},
				edgeRequestList: referencesUnder({ entry, ruleList: edgeRuleList }),
			};
		};

		return { readTerm };
	};

module.exports = moduleFunction({ moduleName });
