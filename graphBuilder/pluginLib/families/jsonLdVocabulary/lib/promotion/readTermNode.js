'use strict';

const {
	termKindList,
	nameStatementNameList: [labelStatementName, conceptLabelStatementName],
	extraDescriptionList,
	statusRule,
	usageNoteStatementName,
	changeHistoryStatementName,
	datatypeRule,
} = require('../vocabularyRules.json');

const entryTypeByRole = Object.fromEntries(termKindList.map(({ entryType, role }) => [role, entryType]));

// What the program derives. The source can't be asked for it.
const derivedPropertyNameList = ['searchText', 'parentId', 'path', 'depth', 'owningName', 'domainCount'];

const uniqueList = (list) => [...new Set(list)];

const nameStatementFor = ({ role }) => (role === 'DmeOptionValue' ? conceptLabelStatementName : labelStatementName);

const textReader =
	({ statementName, addedPrefix = '' }) =>
	({ node, propertyValue, addTerm }) =>
		addTerm({ termId: node.stableId, statementName, statedValue: `${addedPrefix}${propertyValue}` });

// A list of references as JSON text. The publisher may repeat one; it is one fact.
const referenceReader =
	({ statementField, targetField }) =>
	({ node, propertyValue, addTerm }) =>
		uniqueList(JSON.parse(propertyValue).map((reference) => JSON.stringify([reference[statementField], reference[targetField]])))
			.map(JSON.parse)
			.forEach(([statementName, statedValue]) => addTerm({ termId: node.stableId, statementName, statedValue }));

const correspondenceReader = referenceReader({ statementField: 'predicate', targetField: 'target' });

const readerByPropertyName = {
	name: ({ node, propertyValue, addTerm }) =>
		addTerm({ termId: node.stableId, statementName: nameStatementFor(node), statedValue: propertyValue }),
	description: textReader({ statementName: 'description' }),
	...Object.fromEntries(extraDescriptionList.map(({ statementName, propertyName }) => [propertyName, textReader({ statementName })])),
	status: textReader({ statementName: statusRule.statementName, addedPrefix: statusRule.removedPrefix }),
	usageNote: textReader({ statementName: usageNoteStatementName }),
	changeHistoryUrl: textReader({ statementName: changeHistoryStatementName }),
	crossRefs: referenceReader({ statementField: 'locator', targetField: 'raw' }),
	declaredCorrespondenceList: correspondenceReader,
	nativeDeclarationAnomalyList: correspondenceReader,
	// The same references as in crossRefs, once more. One that isn't there too is said here alone.
	rangeDatatypeList: ({ node, propertyValue, addTerm }) => {
		const alreadySaid = JSON.parse(node.propertyByName.crossRefs)
			.filter(({ locator }) => locator === datatypeRule.statementName)
			.map(({ raw }) => raw);
		uniqueList([propertyValue].flat())
			.filter((datatypeId) => !alreadySaid.includes(datatypeId))
			.forEach((statedValue) => addTerm({ termId: node.stableId, statementName: datatypeRule.statementName, statedValue }));
	},
};

// One term's node, each property back at the statement it was made from.
const makeReadTermNode = ({ stableUriPropertyName }) => {
	const ignoredNameSet = new Set([...derivedPropertyNameList, stableUriPropertyName]);

	return ({ statements, node }) => {
		const { stableId, role, propertyByName } = node;
		const entryType = entryTypeByRole[role];
		if (!entryType) {
			statements.addUnread(stableId, role);
			return;
		}
		statements.addTerm({ termId: stableId, statementName: '@type', statedValue: entryType });
		Object.entries(propertyByName)
			.filter(([propertyName]) => !ignoredNameSet.has(propertyName))
			.forEach(([propertyName, propertyValue]) => {
				const readProperty = readerByPropertyName[propertyName];
				if (!readProperty) {
					statements.addUnread(stableId, propertyName, JSON.stringify(propertyValue));
					return;
				}
				readProperty({ node, propertyValue, addTerm: statements.addTerm });
			});
	};
};

module.exports = makeReadTermNode;
