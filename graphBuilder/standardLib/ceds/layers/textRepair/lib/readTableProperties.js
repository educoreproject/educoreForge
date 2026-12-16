'use strict';

// Which CEDS properties each table of the IDS database lists the values of:
//
//     { propertyCedsIdListByTableName: { RefX: ['P000255', …] }, faultList }
//
// The script that makes the tables says so in an extended property of the table itself, CEDS_GlobalId. A column can have one
// too, and that isn't wanted here. One that is written in any other way is a fault: its table would be lost without a word.

const idPropertyPattern =
	/sp_addextendedproperty @name = N'CEDS_GlobalId', @value = N'((?:[^']|'')*)', @level0type = N'SCHEMA', @level0name = N'dbo', @level1type = N'[^']+', @level1name = N'([^']+)'(, @level2type)?/g;

// the same call, however it is written
const anyIdPropertyPattern = /sp_addextendedproperty\b[^']{0,40}'CEDS_GlobalId'/gi;

const readIdList = (idListText) =>
	idListText
		.split(',')
		.map((globalId) => globalId.trim())
		.filter((globalId) => globalId)
		.map((globalId) => `P${globalId}`);

const listFaults = ({ sqlText, readList, ofTableList }) => {
	const readPlaceSet = new Set(readList.map(({ index }) => index));
	const unreadList = [...sqlText.matchAll(anyIdPropertyPattern)].filter(({ index }) => !readPlaceSet.has(index));
	const lineOf = ({ index }) => sqlText.slice(0, index).split('\n').length;
	return [
		...(ofTableList.length === 0 ? ['no table has the property CEDS_GlobalId'] : []),
		...unreadList.map((unread) => `line ${lineOf(unread)}: a CEDS_GlobalId that can't be read`),
	];
};

const readTableProperties = (sqlText) => {
	const readList = [...sqlText.matchAll(idPropertyPattern)];
	const ofTableList = readList.filter(([, , , columnPart]) => !columnPart);
	return {
		propertyCedsIdListByTableName: Object.fromEntries(
			ofTableList.map(([, idListText, tableName]) => [tableName, readIdList(idListText)])
		),
		faultList: listFaults({ sqlText, readList, ofTableList }),
	};
};

module.exports = readTableProperties;
