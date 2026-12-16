'use strict';

// Which CEDS properties each table of the IDS database lists the values of: { RefX: ['P000255', …] }
// The script that makes the tables says so in an extended property of the table itself, CEDS_GlobalId.

const tablePropertyPattern =
	/sp_addextendedproperty @name = N'CEDS_GlobalId', @value = N'((?:[^']|'')*)', @level0type = N'SCHEMA', @level0name = N'dbo', @level1type = N'[^']+', @level1name = N'([^']+)'(?!, @level2type)/g;

const readTableProperties = (sqlText) =>
	Object.fromEntries(
		[...sqlText.matchAll(tablePropertyPattern)].map(([, idListText, tableName]) => [
			tableName,
			idListText
				.split(',')
				.map((globalId) => globalId.trim())
				.filter((globalId) => globalId)
				.map((globalId) => `P${globalId}`),
		]),
	);

module.exports = readTableProperties;
