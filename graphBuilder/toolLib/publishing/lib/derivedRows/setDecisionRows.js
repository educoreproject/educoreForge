'use strict';

// The derived rows of a set of decisions a person made: a tab-separated table after some comment
// lines. One assertion row for each table row; no no-match rows (the table's rows are their own
// records). A set with a record_id column gives each row that address; one without gives none here.
//
// A row is made over the COLUMNS when the set has record_id and over the CELLS when it has not.
// The two differ only for a row with more cells than columns: that is how both were published.

const { readJson, isFilledText } = require('./rowValues');
const { setColumnByRole, setCommentStart, setObjectSourceVersionLineStart, blockFormByShape } = require('./derivedRowRules.json');

const setRowOf = ({ columnList, lineText, hasRecordId }) => {
	const cellList = lineText.split('\t');
	return hasRecordId
		? columnList.reduce((soFar, columnName, columnIndex) => ({ ...soFar, [columnName]: cellList[columnIndex] }), {})
		: cellList.reduce((soFar, cell, cellIndex) => ({ ...soFar, [columnList[cellIndex]]: cell }), {});
};

const setDecisionRows = ({ decisionBlockHash, frozenText }) => {
	const where = `decision block ${decisionBlockHash}`;
	const allLineList = frozenText.split('\n');
	const objectVersionLine = allLineList.find((lineText) => lineText.startsWith(setObjectSourceVersionLineStart));
	const objectSourceVersionText = objectVersionLine === undefined ? null : objectVersionLine.slice(setObjectSourceVersionLineStart.length);
	if (objectSourceVersionText !== null) {
		const { error } = readJson({ jsonText: objectSourceVersionText, doing: `${where}: its object_source_version line` });
		if (error) {
			return { error };
		}
	}
	const tableLineList = allLineList.filter((lineText) => lineText.length > 0 && !lineText.startsWith(setCommentStart));
	const columnList = tableLineList.length ? tableLineList[0].split('\t') : [];
	const hasRecordId = columnList.includes(setColumnByRole.recordId);

	const assertionRowList = [];
	for (let lineIndex = 1; lineIndex < tableLineList.length; lineIndex++) {
		const setRow = setRowOf({ columnList, lineText: tableLineList[lineIndex], hasRecordId });
		const subjectStableId = setRow[setColumnByRole.subject];
		if (!isFilledText(subjectStableId)) {
			return { error: `${where} row ${lineIndex} names no subject` };
		}
		const recordId = setRow[setColumnByRole.recordId];
		assertionRowList.push({
			decisionBlockHash,
			rowOrdinal: lineIndex,
			subjectStableId,
			assertionId: isFilledText(recordId) ? recordId : null,
			assertionRecordJson: JSON.stringify(setRow),
			interpretationEntryJson: null,
		});
	}
	const blockFormRow = {
		decisionBlockHash,
		blockForm: hasRecordId ? blockFormByShape.setWithRecordId : blockFormByShape.setWithoutRecordId,
		subjectStandardName: null,
		subjectStandardVersion: null,
		edgeShapeFault: null,
		objectSourceVersionJson: objectSourceVersionText,
	};
	return { error: '', blockFormRow, assertionRowList, abstentionRowList: [] };
};

module.exports = { setDecisionRows };
