'use strict';

const collectTermStatements = require('./collectTermStatements');
const { languageTag, descriptionStatementNameList, valueKindByStatementName } = require('../vocabularyRules.json');

// What each kind of value states. A publisher may repeat a reference; it is one fact.
const listStatedValues = {
	text: (found) => [found],
	languageMap: (found) => [found[languageTag]],
	referenceList: (found) => [...new Set(found)],
};

// What the publisher's file says, as statements. Every statement of an entry is read, whatever its name.
const readSourceEntries = ({ collectStatements, nativeEntryList, foreignEntryList }) => {
	const statements = collectTermStatements({ collectStatements });

	const addDescriptions = (entry) => {
		const [first, ...otherList] = descriptionStatementNameList
			.filter((statementName) => entry[statementName] !== undefined)
			.map((statementName) => ({ statementName, statedValue: entry[statementName][languageTag] }));
		if (!first) {
			return;
		}
		const termId = entry['@id'];
		statements.addTerm({ termId, statementName: 'description', statedValue: first.statedValue });
		otherList
			.filter(({ statedValue }) => statedValue !== first.statedValue)
			.forEach((other) => statements.addTerm({ termId, ...other }));
	};

	nativeEntryList.forEach((entry) => {
		Object.keys(entry)
			.filter((statementName) => statementName !== '@id' && !descriptionStatementNameList.includes(statementName))
			.forEach((statementName) =>
				listStatedValues[valueKindByStatementName[statementName]](entry[statementName]).forEach((statedValue) =>
					statements.addTerm({ termId: entry['@id'], statementName, statedValue })
				)
			);
		addDescriptions(entry);
	});
	foreignEntryList.forEach(({ '@id': iri, ...foreignStatements }) => statements.addForeign({ iri, statements: foreignStatements }));
	return statements;
};

module.exports = readSourceEntries;
