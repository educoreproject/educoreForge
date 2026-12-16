'use strict';

// The rows of the IDS reference tables, as the script that fills them leaves them on an empty database:
//
//     [{ tableName, code, cellByColumnName: { Description: { value, lineNumber, statementKind } } }]
//
// - An INSERT runs only IF NOT EXISTS a row like it. The second one with the same condition does nothing.
// - ELSE IF @updateExisting = 1 UPDATE … never runs: the script sets @updateExisting to 0.
// - Any other UPDATE changes a row made earlier. The line that wrote a cell last is the one it names.
//
// Each INSERT and UPDATE in the script must be read by one of the patterns, or it is a fault.

const { sqlValueSource, readSqlValue, readSqlValues } = require('./readSqlValues');

const insertPattern =
	/IF NOT EXISTS \(SELECT 1 FROM dbo\.\[([^\]]+)\]((?:[^()']|'(?:[^']|'')*')*)\)\s*(?:BEGIN\s*)?(INSERT INTO dbo\.\[\1\])\(([^)]*)\)\s*(?:VALUES \(([\s\S]*?)\)\s*(?=END\b|ELSE IF @updateExisting)|SELECT ([\s\S]*?)\s+FROM dbo\.\S+ WHERE [\s\S]*?\s*(?=END\b))/g;
const anyInsertPattern = /INSERT INTO dbo\./g;

// The lookbehind passes over the UPDATEs that never run. Some have a FROM and no WHERE [Code], so a match
// that began in one would go on into the statements after it.
const neverRunsSource = 'ELSE IF @updateExisting = 1(?:\\s+BEGIN)?\\s*';
const neverRunsPattern = new RegExp(`${neverRunsSource}UPDATE dbo\\.`, 'g');
const updatePattern = new RegExp(
	`(?<!${neverRunsSource})UPDATE dbo\\.\\[([^\\]]+)\\]\\s*SET ([\\s\\S]*?)\\s*WHERE \\[Code\\] = ('(?:[^']|'')*')`,
	'g',
);
const anyUpdatePattern = /UPDATE dbo\./g;

const assignmentPattern = new RegExp(`\\[([^\\]]+)\\]\\s*=\\s*(${sqlValueSource})`, 'g');

const addressOf = ({ tableName, code }) => `${tableName} ${code}`;

// Counts lines up to a place in the text. Each place asked for must be after the one before.
const makeLineCounter = (text) => {
	let lineStart = 0;
	let lineNumber = 1;
	return (place) => {
		for (let lineEnd = text.indexOf('\n', lineStart); lineEnd !== -1 && lineEnd < place; lineEnd = text.indexOf('\n', lineStart)) {
			lineStart = lineEnd + 1;
			lineNumber += 1;
		}
		return lineNumber;
	};
};

const countUnread = ({ sqlText, anyPattern, readCount, what }) => {
	const allCount = (sqlText.match(anyPattern) || []).length;
	return allCount === readCount ? [] : [`${allCount - readCount} of ${allCount} ${what} statements are in a form nobody has seen`];
};

// --------------------------------------------------
// INSERT

const readInserts = (sqlText) => {
	const countLine = makeLineCounter(sqlText);
	const conditionSet = new Set();
	const rowList = [];
	const faultList = [];
	const matchList = [...sqlText.matchAll(insertPattern)];

	matchList.forEach((match) => {
		const [matchText, tableName, conditionText, insertText, columnListText, valueListText, selectListText] = match;
		const condition = `${tableName} ${conditionText.trim()}`;
		if (conditionSet.has(condition)) {
			return;
		}
		conditionSet.add(condition);
		const lineNumber = countLine(match.index + matchText.indexOf(insertText));
		const columnNameList = columnListText.split(',').map((columnText) => columnText.trim().replace(/^\[|\]$/g, ''));
		const valueList = readSqlValues(valueListText ?? selectListText);
		if (valueList.length !== columnNameList.length) {
			faultList.push(`line ${lineNumber}: ${columnNameList.length} columns and ${valueList.length} values`);
		}
		const cellByColumnName = Object.fromEntries(
			columnNameList.map((columnName, index) => [columnName, { value: valueList[index], lineNumber, statementKind: 'insert' }]),
		);
		rowList.push({ tableName, code: cellByColumnName.Code?.value, cellByColumnName });
	});

	return {
		rowList,
		skippedInsertCount: matchList.length - conditionSet.size,
		faultList: [...faultList, ...countUnread({ sqlText, anyPattern: anyInsertPattern, readCount: matchList.length, what: 'INSERT' })],
	};
};

// --------------------------------------------------
// UPDATE

const updateRows = ({ sqlText, rowList }) => {
	const countLine = makeLineCounter(sqlText);
	const rowListByAddress = Object.groupBy(rowList, addressOf);
	const faultList = [];
	const matchList = [...sqlText.matchAll(updatePattern)];

	const neverRunsCount = (sqlText.match(neverRunsPattern) || []).length;

	matchList.forEach((match) => {
		const [, tableName, assignmentListText, codeText] = match;
		const lineNumber = countLine(match.index);
		const changedRowList = rowListByAddress[addressOf({ tableName, code: readSqlValue(codeText) })] || [];
		if (changedRowList.length === 0) {
			faultList.push(`line ${lineNumber}: no row of ${tableName} has the code ${codeText}`);
		}
		if (/[^\s,]/.test(assignmentListText.replace(assignmentPattern, ''))) {
			faultList.push(`line ${lineNumber}: can't read SET ${assignmentListText.slice(0, 60)}`);
		}
		[...assignmentListText.matchAll(assignmentPattern)].forEach(([, columnName, valueText]) =>
			changedRowList.forEach((row) => {
				row.cellByColumnName[columnName] = { value: readSqlValue(valueText), lineNumber, statementKind: 'update' };
			}),
		);
	});

	const readCount = matchList.length + neverRunsCount;
	return [...faultList, ...countUnread({ sqlText, anyPattern: anyUpdatePattern, readCount, what: 'UPDATE' })];
};

// --------------------------------------------------

const readReferenceRows = (sqlText) => {
	const { rowList, skippedInsertCount, faultList } = readInserts(sqlText);
	const updateFaultList = updateRows({ sqlText, rowList });
	return { rowList, skippedInsertCount, faultList: [...faultList, ...updateFaultList] };
};

module.exports = readReferenceRows;
