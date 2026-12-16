'use strict';

const { checkEqual, checkIncludes, finish } = require('../../../../../../test/testKit');
const { readSqlValues } = require('../readSqlValues');
const readTableProperties = require('../readTableProperties');
const readReferenceRows = require('../readReferenceRows');

checkEqual('values', readSqlValues("'a, b', N'it''s', NULL, 4.00, [OtherId] , ''"), ['a, b', "it's", null, '4.00', '[OtherId]', '']);

// --------------------------------------------------
// WHICH PROPERTIES A TABLE IS FOR

const nameProperty = ({ idListText, tableName, ending = '' }) =>
	`EXEC sp_addextendedproperty @name = N'CEDS_GlobalId', @value = N'${idListText}', @level0type = N'SCHEMA', @level0name = N'dbo', @level1type = N'TABLE', @level1name = N'${tableName}'${ending}\n`;

checkEqual(
	'a table’s own properties, not those of its columns',
	readTableProperties(
		nameProperty({ idListText: '000255, 000256', tableName: 'RefOne' }) +
			nameProperty({ idListText: '000999', tableName: 'RefTwo', ending: ", @level2type = N'COLUMN', @level2name = N'Code'" }),
	),
	{ propertyCedsIdListByTableName: { RefOne: ['P000255', 'P000256'] }, faultList: [] },
);
const oneTable = nameProperty({ idListText: '000255', tableName: 'RefOne' });
const faultsOf = (sqlText) => readTableProperties(sqlText).faultList;
checkEqual('one that is written otherwise', faultsOf(oneTable + oneTable.replace('@name = ', '@name=')), ["line 2: a CEDS_GlobalId that can't be read"]);
checkEqual('no table has it', faultsOf(nameProperty({ idListText: '1', tableName: 'RefTwo', ending: ', @level2type' })), [
	'no table has the property CEDS_GlobalId',
]);

// --------------------------------------------------
// THE ROWS THE SCRIPT LEAVES

const insertOne = (description, condition = "WHERE [Code] = 'a'") =>
	`IF NOT EXISTS (SELECT 1 FROM dbo.[RefOne] ${condition}) BEGIN INSERT INTO dbo.[RefOne]([Code], [Description])\nVALUES ('a', '${description}') END\n`;
const updateOne = (code, description) => `UPDATE dbo.[RefOne]\nSET [Description] = '${description}'\nWHERE [Code] = '${code}'\n`;
const neverRunsFrom = "ELSE IF @updateExisting = 1 BEGIN UPDATE dbo.[RefOne]\nSET [Description] = 'x'\nFROM dbo.[RefOne] r END\n";
const insertSelect =
	"IF NOT EXISTS (SELECT 1 FROM dbo.[RefTwo] r WHERE r.[Code] = 'b') BEGIN INSERT INTO dbo.[RefTwo]([Code], [OneId])\nSELECT 'b', [OneId]\nFROM dbo.RefOne WHERE Description = 'first'\nEND\n";

const describe = (sqlText) => {
	const { rowList, skippedInsertCount, faultList } = readReferenceRows(sqlText);
	return {
		rowList: rowList.map(({ tableName, code, cellByColumnName: { Description } }) =>
			[tableName, code, Description?.value, Description?.lineNumber, Description?.statementKind].join(' '),
		),
		skippedInsertCount,
		faultList,
	};
};

checkEqual('an insert, and one that does nothing', describe(insertOne('first') + insertOne('second')), {
	rowList: ['RefOne a first 1 insert'],
	skippedInsertCount: 1,
	faultList: [],
});
checkEqual('an update after one that never runs', describe(insertOne('first') + neverRunsFrom + updateOne('a', 'it, again')), {
	rowList: ['RefOne a it, again 6 update'],
	skippedInsertCount: 0,
	faultList: [],
});
checkEqual('an update that never runs', describe(`${insertOne('first')}ELSE IF @updateExisting = 1 ${updateOne('a', 'x')}`).rowList, [
	'RefOne a first 1 insert',
]);
checkEqual('an insert with a select', describe(insertOne('first') + insertSelect).rowList.length, 2);

const readFaults = (sqlText) => describe(sqlText).faultList.join('\n');
checkIncludes('a value too many', readFaults(insertOne("first', 'more")), 'line 1: 2 columns and 3 values');
checkIncludes('an update of no row', readFaults(insertOne('first') + updateOne('c', 'x')), "line 3: no row of RefOne has the code 'c'");
checkIncludes(
	'a SET nobody can read',
	readFaults(insertOne('first') + updateOne('a', 'x').replace('[Description]', 'Description')),
	"line 3: can't read SET Description",
);
checkIncludes('an insert without its condition', readFaults("INSERT INTO dbo.[RefOne]([Code]) VALUES ('a') END"), '1 of 1 INSERT statements');
checkIncludes('an update in another form', readFaults("UPDATE dbo.[RefOne] SET [Code] = 'b'"), '1 of 1 UPDATE statements');

finish();
