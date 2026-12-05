'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scd2022TableLoader.js — the H2 loader for the SCD 2022 edition forge (odite P1c): the ONE place the source enters the forge, so the
// one place it refuses. Its own reader (ruling R1 b), modelled on forges/scd/lib/scdTableLoader.js, which it does not touch.
// The framework has already verified the file against SHA256SUMS. The snapshot's source profile (lib/sourceProfile/<snapshotKey>.json)
// says what the source must look like. This loader reads the Markdown's captioned HTML tables with a STRICT reader of exactly the
// subset the source uses, and refuses by name:
//   - a caption the profile does not list, a caption twice, a profile table the source lacks, a <table> with no caption;
//   - a caption text or a header row that departs from the profile;
//   - any table line other than <table> <thead> <tbody> </thead> </tbody> </table> and one-line <tr>…</tr> rows, in that order;
//   - a cell holding anything but text and <code>…</code> (no other tag, no entity: '&' is never decoded, so it is refused);
//   - a row whose cell count is not the header's; an empty cell anywhere;
//   - THE NOTE ROW (this edition's form, unlike the draft's NOTE block): a <td colspan> row in a table the profile does not declare,
//     a declared table without one, two of them, one that is not the last row, one whose colspan is not the header's width, text
//     before its first NOTE, numbering that is not 1..n (or a lone unnumbered NOTE), a separator other than one space, trailing
//     whitespace no M1 entry declares, a NOTE beginning with a clause number no E4 entry declares;
//   - a NOTE line outside any table;
//   - a "See NOTE n" in a definition whose table states no NOTE n, or a definition that mentions a NOTE in any other form.
// Errata are SELF-RETIRING: a declared erratum the source no longer shows is refused, naming it. It returns every table's cells
// VERBATIM, addressed by header; each row with its line number and the errata that apply to it; each table's NOTEs in order, and the
// heading it sits under. It interprets nothing: that is the walk's.

const fs = require('fs');
const path = require('path');
const { sourceProfileFor } = require('./scd2022SourceProfiles');

const ROW_LINE_REGEX = /^<tr>(.*)<\/tr>$/;
const CELL_REGEX = /<(td|th)>(.*?)<\/\1>/g;
const CODE_SPAN_REGEX = /<code>([^<]*)<\/code>/g;
const FORBIDDEN_CELL_CHARACTER_REGEX = /[<>&]/;
const NOTE_NUMBER_REGEX = /NOTE (\d+)/g;
const STRAY_NOTE_LINE_REGEX = /^(> )?\**NOTE\b/;
const TABLE_SKELETON = Object.freeze({ OPEN: '<table>', HEAD_OPEN: '<thead>', HEAD_CLOSE: '</thead>', BODY_OPEN: '<tbody>', BODY_CLOSE: '</tbody>', CLOSE: '</table>' });
const NOTE_ROW_PREFIX = '<tr><td colspan';

const refusal = (what) => ({ refusalText: `${moduleName} REFUSED: ${what}` });

// cellListOf — a row line's cells as verbatim text: { cellKind, cellList } | { refusalText }
const cellListOf = ({ rowLine, lineNumber, tableNumber }) => {
	const rowMatch = rowLine.match(ROW_LINE_REGEX);
	if (rowMatch === null) {
		return refusal(`Table ${tableNumber} line ${lineNumber} is not a one-line <tr>…</tr> row: ${JSON.stringify(rowLine.slice(0, 80))}`);
	}
	const cellMatchList = [...rowMatch[1].matchAll(CELL_REGEX)];
	if (cellMatchList.map((oneMatch) => oneMatch[0]).join('') !== rowMatch[1]) {
		return refusal(`Table ${tableNumber} line ${lineNumber} holds text outside its <td>/<th> cells`);
	}
	const cellKindList = Array.from(new Set(cellMatchList.map((oneMatch) => oneMatch[1])));
	if (cellKindList.length !== 1) {
		return refusal(`Table ${tableNumber} line ${lineNumber} mixes <td> and <th> cells, or has none`);
	}
	const cellList = cellMatchList.map((oneMatch) => oneMatch[2].replace(CODE_SPAN_REGEX, '$1'));
	const badCellIndex = cellList.findIndex((cellText) => FORBIDDEN_CELL_CHARACTER_REGEX.test(cellText));
	if (badCellIndex !== -1) {
		return refusal(`Table ${tableNumber} line ${lineNumber} cell ${badCellIndex + 1} holds markup other than <code> or an entity: ${JSON.stringify(cellList[badCellIndex].slice(0, 80))}`);
	}
	return { cellKind: cellKindList[0], cellList };
};

// firstProblemTextOf — the first non-empty text a list of checks returns, else ''
const firstProblemTextOf = (checkList) => {
	for (let checkIndex = 0; checkIndex < checkList.length; checkIndex++) {
		const problemText = checkList[checkIndex]();
		if (problemText !== '') {
			return problemText;
		}
	}
	return '';
};

// loaderFor — the loader over one snapshot's source profile. loadSource chooses the profile from the snapshot directory; a test
// hands readTables a profile with an erratum removed, to show the strict reader then refuses the real source
const loaderFor = ({ sourceProfile }) => {
	const captionRegex = new RegExp(sourceProfile.captionPatternSource);
	const headingRegex = new RegExp(sourceProfile.headingPatternSource);
	const noteReferenceRegex = new RegExp(sourceProfile.noteReferencePatternSource);
	const noteRule = sourceProfile.tableNoteRowRule;
	const noteRowRegex = new RegExp(noteRule.noteRowPatternSource);
	const noteSplitRegex = new RegExp(noteRule.noteSplitPatternSource);
	const clauseNumberRegex = new RegExp(noteRule.clauseNumberPatternSource);
	const profileTableByNumber = sourceProfile.tableList.reduce((byNumber, oneTable) => ({ ...byNumber, [oneTable.tableNumber]: oneTable }), {});

	// noteListOf — one NOTE row's cell as its NOTEs, verbatim, each checked: { noteList, trailingSpaceCount } | { problemText }
	const noteListOf = ({ tableNumber, cellText, lineNumber }) => {
		if (FORBIDDEN_CELL_CHARACTER_REGEX.test(cellText)) {
			return { problemText: `Table ${tableNumber}'s NOTE row (line ${lineNumber}) holds markup or an entity` };
		}
		const partList = cellText.split(noteSplitRegex);
		if (partList[0] !== '') {
			return { problemText: `Table ${tableNumber}'s NOTE row (line ${lineNumber}) has text before its first NOTE: ${JSON.stringify(partList[0].slice(0, 60))}` };
		}
		const rawNoteList = [];
		for (let partIndex = 1; partIndex < partList.length; partIndex += 2) {
			rawNoteList.push({ noteNumber: partList[partIndex] === undefined ? '' : partList[partIndex], rawText: partList[partIndex + 1] });
		}
		const numberList = rawNoteList.map((oneNote) => oneNote.noteNumber);
		const isLoneUnnumbered = numberList.length === 1 && numberList[0] === '';
		const isConsecutive = numberList.length > 0 && numberList.every((noteNumber, noteIndex) => noteNumber === String(noteIndex + 1));
		if (!isLoneUnnumbered && !isConsecutive) {
			return { problemText: `Table ${tableNumber}'s NOTE row (line ${lineNumber}) numbers its NOTEs ${JSON.stringify(numberList)}, not 1 to ${numberList.length} (nor one unnumbered NOTE)` };
		}
		const separatorText = noteRule.noteSeparatorText;
		const badSeparatorNote = rawNoteList.slice(0, -1).find((oneNote) => !oneNote.rawText.endsWith(separatorText) || oneNote.rawText.slice(0, -separatorText.length).endsWith(' '));
		if (badSeparatorNote !== undefined) {
			return { problemText: `Table ${tableNumber}'s NOTE row (line ${lineNumber}): NOTE ${badSeparatorNote.noteNumber} is not followed by exactly the declared separator ${JSON.stringify(separatorText)}` };
		}
		const lastRawText = rawNoteList[rawNoteList.length - 1].rawText;
		const trailingSpaceCount = lastRawText.length - lastRawText.replace(/ +$/, '').length;
		const declaredTrailing = noteRule.trailingWhitespaceErratumList.find((oneEntry) => oneEntry.tableNumber === tableNumber);
		const declaredCount = declaredTrailing === undefined ? 0 : declaredTrailing.trailingSpaceCount;
		if (trailingSpaceCount !== declaredCount) {
			return { problemText: `Table ${tableNumber}'s NOTE row ends with ${trailingSpaceCount} trailing space(s) where ${declaredCount} is declared${declaredTrailing === undefined ? ' (no M1 entry declares trailing whitespace for it)' : ` (erratum ${declaredTrailing.erratumId}: if upstream removed it, retire the erratum)`}` };
		}
		const noteList = rawNoteList.map((oneNote, noteIndex) => {
			const noteText = noteIndex < rawNoteList.length - 1 ? oneNote.rawText.slice(0, -separatorText.length) : oneNote.rawText.slice(0, oneNote.rawText.length - trailingSpaceCount);
			const clauseMatch = noteText.match(clauseNumberRegex);
			return { noteNumber: oneNote.noteNumber, noteText, clauseNumber: clauseMatch === null ? '' : clauseMatch[1] };
		});
		for (let noteIndex = 0; noteIndex < noteList.length; noteIndex++) {
			const oneNote = noteList[noteIndex];
			const declaration = noteRule.clauseNumberedNoteErratumList.find((oneEntry) => oneEntry.tableNumber === tableNumber && oneEntry.noteNumber === oneNote.noteNumber);
			if (oneNote.clauseNumber !== '' && declaration === undefined) {
				return { problemText: `Table ${tableNumber} NOTE ${oneNote.noteNumber} begins with the clause number '${oneNote.clauseNumber}', and no E4 entry declares it` };
			}
		}
		return { noteList, trailingSpaceCount };
	};

	// clauseNumberPinProblemOf — every E4 entry still holds (self-retiring)
	const clauseNumberPinProblemOf = ({ tableByNumber }) => {
		const staleEntry = noteRule.clauseNumberedNoteErratumList.find((oneEntry) => {
			const oneTable = tableByNumber[oneEntry.tableNumber];
			const oneNote = oneTable === undefined ? undefined : oneTable.noteList.find((candidate) => candidate.noteNumber === oneEntry.noteNumber);
			return oneNote === undefined || oneNote.clauseNumber !== oneEntry.clauseNumber;
		});
		return staleEntry === undefined ? '' : `erratum ${staleEntry.erratumId} declares Table ${staleEntry.tableNumber} NOTE ${staleEntry.noteNumber} begins with '${staleEntry.clauseNumber}', which the source no longer says: retire the erratum`;
	};

	// tableBodyOf — one table's lines from <table> to </table>, read strictly: { table, endLineIndex } | { refusalText }
	const tableBodyOf = ({ lineList, openLineIndex, tableNumber, profileTable }) => {
		const markupLineList = [];
		const rowEntryList = [];
		let lineIndex = openLineIndex;
		while (lineIndex < lineList.length && lineList[lineIndex] !== TABLE_SKELETON.CLOSE) {
			const lineText = lineList[lineIndex];
			if (lineText.startsWith('<tr>')) {
				rowEntryList.push({ lineNumber: lineIndex + 1, rowLine: lineText });
			} else {
				markupLineList.push(lineText);
			}
			lineIndex += 1;
		}
		if (lineIndex >= lineList.length) {
			return refusal(`Table ${tableNumber} has no </table>`);
		}
		markupLineList.push(TABLE_SKELETON.CLOSE);
		if (markupLineList.join('|') !== Object.values(TABLE_SKELETON).join('|')) {
			return refusal(`Table ${tableNumber}'s markup lines are ${JSON.stringify(markupLineList)}, not ${JSON.stringify(Object.values(TABLE_SKELETON))}`);
		}
		const noteRowIndexList = rowEntryList.map((oneEntry, entryIndex) => (oneEntry.rowLine.startsWith(NOTE_ROW_PREFIX) ? entryIndex : -1)).filter((entryIndex) => entryIndex !== -1);
		const isNoteRowDeclared = noteRule.tableNumberList.indexOf(tableNumber) !== -1;
		if (noteRowIndexList.length > 0 && !isNoteRowDeclared) {
			return refusal(`Table ${tableNumber} line ${rowEntryList[noteRowIndexList[0]].lineNumber} has a colspan NOTE row, which the profile does not declare for it`);
		}
		if (noteRowIndexList.length === 0 && isNoteRowDeclared) {
			return refusal(`Table ${tableNumber} has no colspan NOTE row, which the profile declares for it`);
		}
		if (noteRowIndexList.length > 1) {
			return refusal(`Table ${tableNumber} has ${noteRowIndexList.length} colspan NOTE rows where one is declared`);
		}
		let noteRead = { noteList: [], trailingSpaceCount: 0 };
		let noteRowLineNumber = null;
		if (noteRowIndexList.length === 1) {
			const noteEntry = rowEntryList[noteRowIndexList[0]];
			noteRowLineNumber = noteEntry.lineNumber;
			if (noteRowIndexList[0] !== rowEntryList.length - 1) {
				return refusal(`Table ${tableNumber}'s NOTE row (line ${noteEntry.lineNumber}) is not its last row`);
			}
			const noteRowMatch = noteEntry.rowLine.match(noteRowRegex);
			if (noteRowMatch === null) {
				return refusal(`Table ${tableNumber}'s NOTE row (line ${noteEntry.lineNumber}) is not one <td colspan="n"> cell: ${JSON.stringify(noteEntry.rowLine.slice(0, 80))}`);
			}
			if (Number(noteRowMatch[1]) !== profileTable.headerList.length) {
				return refusal(`Table ${tableNumber}'s NOTE row (line ${noteEntry.lineNumber}) spans colspan="${noteRowMatch[1]}" where the header has ${profileTable.headerList.length} columns`);
			}
			noteRead = noteListOf({ tableNumber, cellText: noteRowMatch[2], lineNumber: noteEntry.lineNumber });
			if (noteRead.problemText !== undefined) {
				return refusal(noteRead.problemText);
			}
		}
		const parsedRowList = [];
		const dataEntryList = rowEntryList.filter((oneEntry, entryIndex) => noteRowIndexList.indexOf(entryIndex) === -1);
		for (let rowIndex = 0; rowIndex < dataEntryList.length; rowIndex++) {
			const parsedRow = cellListOf({ ...dataEntryList[rowIndex], tableNumber });
			if (parsedRow.refusalText !== undefined) {
				return parsedRow;
			}
			parsedRowList.push({ ...parsedRow, lineNumber: dataEntryList[rowIndex].lineNumber });
		}
		if (parsedRowList.length === 0 || parsedRowList[0].cellKind !== 'th' || parsedRowList.slice(1).some((oneRow) => oneRow.cellKind !== 'td')) {
			return refusal(`Table ${tableNumber} must have one <th> header row followed by <td> rows`);
		}
		const headerList = parsedRowList[0].cellList;
		if (JSON.stringify(headerList) !== JSON.stringify(profileTable.headerList)) {
			return refusal(`Table ${tableNumber}'s header is ${JSON.stringify(headerList)}, not the profile's ${JSON.stringify(profileTable.headerList)}`);
		}
		return { table: { headerList, rawRowList: parsedRowList.slice(1), noteList: noteRead.noteList, noteRowLineNumber, noteRowTrailingSpaceCount: noteRead.trailingSpaceCount }, endLineIndex: lineIndex };
	};

	// tablesOf — every captioned table of the source, read strictly: { tableByNumber } | { refusalText }
	const tablesOf = ({ sourceText }) => {
		const lineList = sourceText.split('\n');
		const tableOpenCount = lineList.filter((oneLine) => oneLine === TABLE_SKELETON.OPEN).length;
		const tableByNumber = {};
		let headingText = '';
		let lineIndex = 0;
		while (lineIndex < lineList.length) {
			if (STRAY_NOTE_LINE_REGEX.test(lineList[lineIndex])) {
				return refusal(`line ${lineIndex + 1} states a NOTE outside any table row; this edition's NOTEs live in each table's colspan NOTE row`);
			}
			const headingMatch = lineList[lineIndex].match(headingRegex);
			if (headingMatch !== null) {
				headingText = headingMatch[1];
			}
			const captionMatch = lineList[lineIndex].match(captionRegex);
			if (captionMatch === null) {
				lineIndex += 1;
				continue;
			}
			const tableNumber = Number(captionMatch[1]);
			const captionText = captionMatch[2];
			const captionLineNumber = lineIndex + 1;
			const profileTable = profileTableByNumber[tableNumber];
			if (profileTable === undefined) {
				return refusal(`the source captions a Table ${tableNumber} (line ${captionLineNumber}) that the profile does not list`);
			}
			if (tableByNumber[tableNumber] !== undefined) {
				return refusal(`the source captions Table ${tableNumber} twice (lines ${tableByNumber[tableNumber].captionLineNumber} and ${captionLineNumber})`);
			}
			if (captionText !== profileTable.caption) {
				return refusal(`Table ${tableNumber}'s caption is ${JSON.stringify(captionText)}, not the profile's ${JSON.stringify(profileTable.caption)}`);
			}
			lineIndex += 1;
			while (lineIndex < lineList.length && lineList[lineIndex] === '') {
				lineIndex += 1;
			}
			if (lineList[lineIndex] !== TABLE_SKELETON.OPEN) {
				return refusal(`Table ${tableNumber}'s caption (line ${captionLineNumber}) is not followed by <table> (line ${lineIndex + 1} is ${JSON.stringify((lineList[lineIndex] || '').slice(0, 60))})`);
			}
			const bodyRead = tableBodyOf({ lineList, openLineIndex: lineIndex, tableNumber, profileTable });
			if (bodyRead.refusalText !== undefined) {
				return bodyRead;
			}
			tableByNumber[tableNumber] = { tableNumber, caption: captionText, captionLineNumber, headingText, ...bodyRead.table };
			lineIndex = bodyRead.endLineIndex + 1;
		}
		const missingTable = sourceProfile.tableList.find((oneTable) => tableByNumber[oneTable.tableNumber] === undefined);
		if (missingTable !== undefined) {
			return refusal(`the profile's Table ${missingTable.tableNumber} (${missingTable.caption}) is not captioned in the source`);
		}
		if (tableOpenCount !== Object.keys(tableByNumber).length) {
			return refusal(`the source has ${tableOpenCount} <table> lines but ${Object.keys(tableByNumber).length} captioned tables: a table without a caption cannot be addressed`);
		}
		return { tableByNumber };
	};

	// rowsAddressedOf — each raw row's cells by header: { tableByNumber } | { refusalText }
	const rowsAddressedOf = ({ tableByNumber }) => {
		const addressedTableByNumber = {};
		const tableNumberList = Object.keys(tableByNumber).map(Number);
		for (let tableIndex = 0; tableIndex < tableNumberList.length; tableIndex++) {
			const oneTable = tableByNumber[tableNumberList[tableIndex]];
			const rowList = [];
			for (let rowIndex = 0; rowIndex < oneTable.rawRowList.length; rowIndex++) {
				const { cellList, lineNumber } = oneTable.rawRowList[rowIndex];
				if (cellList.length !== oneTable.headerList.length) {
					return refusal(`Table ${oneTable.tableNumber} line ${lineNumber} (row '${cellList[0]}') has ${cellList.length} cells where the header has ${oneTable.headerList.length}; no erratum declares a row shape in this edition`);
				}
				const emptyCellIndex = cellList.indexOf('');
				if (emptyCellIndex !== -1) {
					return refusal(`Table ${oneTable.tableNumber} line ${lineNumber} (row '${cellList[0]}') has an empty ${oneTable.headerList[emptyCellIndex]} cell; no cell of this edition is empty and no erratum declares one`);
				}
				const cellByHeader = oneTable.headerList.reduce((byHeader, oneHeader, headerIndex) => ({ ...byHeader, [oneHeader]: cellList[headerIndex] }), {});
				rowList.push({ lineNumber, cellByHeader, erratumIdList: [] });
			}
			const { rawRowList, ...tableDescription } = oneTable;
			addressedTableByNumber[oneTable.tableNumber] = { ...tableDescription, rowList, noteByNumber: oneTable.noteList.filter((oneNote) => oneNote.noteNumber !== '').reduce((byNumber, oneNote) => ({ ...byNumber, [oneNote.noteNumber]: oneNote.noteText }), {}) };
		}
		return { tableByNumber: addressedTableByNumber };
	};

	const rowOf = ({ oneTable, firstCell }) => oneTable.rowList.find((oneRow) => oneRow.cellByHeader[oneTable.headerList[0]] === firstCell);
	const stampErratum = ({ oneRow, erratumId }) => {
		if (oneRow.erratumIdList.indexOf(erratumId) === -1) {
			oneRow.erratumIdList.push(erratumId);
		}
	};

	// cellPinProblemOf — the cell-text pins (E1, E2) still hold, each stamped on its row
	const cellPinProblemOf = ({ tableByNumber }) => {
		for (let pinIndex = 0; pinIndex < sourceProfile.cellTextErratumList.length; pinIndex++) {
			const onePin = sourceProfile.cellTextErratumList[pinIndex];
			const matchedRow = rowOf({ oneTable: tableByNumber[onePin.tableNumber], firstCell: onePin.rowFirstCell });
			if (matchedRow === undefined || matchedRow.cellByHeader[onePin.header] !== onePin.cellText) {
				return `erratum ${onePin.erratumId} declares Table ${onePin.tableNumber} row '${onePin.rowFirstCell}' ${onePin.header} is ${JSON.stringify(onePin.cellText)}, which the source no longer says: retire the erratum`;
			}
			stampErratum({ oneRow: matchedRow, erratumId: onePin.erratumId });
		}
		return '';
	};

	// tableShapePinProblemOf — the table-shape errata (E3: a table lacks a column) still hold
	const tableShapePinProblemOf = ({ tableByNumber }) => {
		const staleHeaderErratum = sourceProfile.tableShapeErratumList.find((oneErratum) => tableByNumber[oneErratum.tableNumber].headerList.indexOf(oneErratum.lacksHeader) !== -1);
		return staleHeaderErratum === undefined ? '' : `erratum ${staleHeaderErratum.erratumId} declares Table ${staleHeaderErratum.tableNumber} lacks a '${staleHeaderErratum.lacksHeader}' column, which it now has: retire the erratum`;
	};

	// noteReferenceProblemOf — every "See NOTE n" in a definition names a NOTE its own table states
	const noteReferenceProblemOf = ({ tableByNumber }) => {
		const tableList = Object.values(tableByNumber);
		for (let tableIndex = 0; tableIndex < tableList.length; tableIndex++) {
			const oneTable = tableList[tableIndex];
			const danglingRow = oneTable.rowList.find((oneRow) => {
				const referenceMatch = (oneRow.cellByHeader.Definition || '').match(noteReferenceRegex);
				return referenceMatch !== null && [...referenceMatch[1].matchAll(NOTE_NUMBER_REGEX)].some((noteMatch) => oneTable.noteByNumber[noteMatch[1]] === undefined);
			});
			if (danglingRow !== undefined) {
				return `Table ${oneTable.tableNumber} line ${danglingRow.lineNumber} refers to a NOTE its table does not state: ${JSON.stringify(danglingRow.cellByHeader.Definition.match(noteReferenceRegex)[0])}`;
			}
		}
		return '';
	};

	// noteCitationProblemOf — a Definition cell that mentions a NOTE cites it by the declared pattern, or the snapshot refuses
	const noteCitationProblemOf = ({ tableByNumber }) => {
		const rule = sourceProfile.noteCitationRule;
		const mentionRegex = new RegExp(rule.mentionPatternSource, rule.mentionPatternFlags);
		const citationRegex = new RegExp(rule.citationPatternSource, rule.citationPatternFlags);
		const tableList = Object.values(tableByNumber);
		for (let tableIndex = 0; tableIndex < tableList.length; tableIndex++) {
			const strayRow = tableList[tableIndex].rowList.find((oneRow) => {
				const definitionText = oneRow.cellByHeader[rule.definitionHeader];
				return definitionText !== undefined && mentionRegex.test(definitionText) && !citationRegex.test(definitionText);
			});
			if (strayRow !== undefined) {
				return `Table ${tableList[tableIndex].tableNumber} line ${strayRow.lineNumber} mentions a NOTE outside the declared citation form ('See NOTE n[ and NOTE m].' at the end): ${JSON.stringify(strayRow.cellByHeader[rule.definitionHeader].slice(-80))}`;
			}
		}
		return '';
	};

	// readTables — the source text, read strictly, addressed by header, errata checked: { tableByNumber } | { refusalText }
	const readTables = ({ sourceText }) => {
		const tablesRead = tablesOf({ sourceText });
		if (tablesRead.refusalText !== undefined) {
			return tablesRead;
		}
		const rowsRead = rowsAddressedOf({ tableByNumber: tablesRead.tableByNumber });
		if (rowsRead.refusalText !== undefined) {
			return rowsRead;
		}
		const { tableByNumber } = rowsRead;
		const problemText = firstProblemTextOf([
			() => clauseNumberPinProblemOf({ tableByNumber }),
			() => cellPinProblemOf({ tableByNumber }),
			() => tableShapePinProblemOf({ tableByNumber }),
			() => noteReferenceProblemOf({ tableByNumber }),
			() => noteCitationProblemOf({ tableByNumber }),
		]);
		return problemText === '' ? { tableByNumber } : refusal(problemText);
	};

	return { readTables };
};

// loadSource — the H2 load: { sourcePath, additionalSourceInputPathByName, xLog }, callback(errString, loaded)
const loadSource = ({ sourcePath, additionalSourceInputPathByName, xLog }, callback) => {
	const profileRead = sourceProfileFor({ snapshotDirPath: path.dirname(sourcePath) });
	if (profileRead.refusalText !== undefined) {
		callback(profileRead.refusalText);
		return;
	}
	const { sourceProfile, snapshotKey } = profileRead;
	if (path.basename(sourcePath) !== sourceProfile.sourceFileName || !fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) {
		callback(`${moduleName} REFUSED: sourcePath '${sourcePath}' is not snapshot ${snapshotKey}'s source file '${sourceProfile.sourceFileName}' (parserDescriptor.ini sourceFile)`);
		return;
	}
	const tablesRead = loaderFor({ sourceProfile }).readTables({ sourceText: fs.readFileSync(sourcePath, 'utf8') });
	if (tablesRead.refusalText !== undefined) {
		callback(tablesRead.refusalText);
		return;
	}
	const rowCount = Object.values(tablesRead.tableByNumber).reduce((total, oneTable) => total + oneTable.rowList.length, 0);
	const noteCount = Object.values(tablesRead.tableByNumber).reduce((total, oneTable) => total + oneTable.noteList.length, 0);
	xLog.status(`[${moduleName}] snapshot ${snapshotKey}: ${Object.keys(tablesRead.tableByNumber).length} captioned tables, ${rowCount} rows, ${noteCount} NOTEs`);
	callback('', { tableByNumber: tablesRead.tableByNumber, sourceProfile, snapshotKey, sourceFileName: sourceProfile.sourceFileName });
};

module.exports = { loadSource, loaderFor, moduleName };
