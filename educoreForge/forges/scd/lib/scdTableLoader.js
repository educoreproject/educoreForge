'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdTableLoader.js — the H2 loader for the SCD forge bundle (odite P1): the ONE place the source enters the forge, so the one place
// it refuses. The framework has already verified the file against SHA256SUMS. The snapshot's own source profile
// (lib/sourceProfile/<snapshotKey>.json, scdSourceProfiles.js) says what the source must look like. This loader reads the Markdown's
// captioned HTML tables, and the NOTE block after each, with a STRICT reader of exactly the subset the source uses. It refuses by name:
//   - a caption the profile does not list, a caption twice, a profile table the source lacks, a <table> with no caption;
//   - a caption text or a header row that departs from the profile;
//   - any table line other than <table> <thead> <tbody> </thead> </tbody> </table> and one-line <tr>…</tr> rows, in that order;
//   - a cell holding anything but text and <code>…</code> (no other tag, no entity: '&' is never decoded, so it is refused);
//   - a row whose cell count is not the header's, unless a row-shape erratum declares that exact row and count;
//   - an empty cell in a normative column of a Clause 5 property table that no D4 pin declares;
//   - a term defined by SCD whose Clause 8 Description is not its Clause 5 definition (8.1), unless a D8 entry declares the row;
//   - a "See NOTE n" in a definition whose table states no NOTE n, or a definition that mentions a NOTE in any other form;
//   - an empty cell in a Clause 8 table or the namespace table.
// Errata are SELF-RETIRING: a declared erratum the source no longer shows is refused, naming it, so the list cannot outlive its
// reason. It returns every table's cells VERBATIM, addressed by header; each row with its line number and the errata that apply to
// it; each table's NOTEs by number and the heading it sits under. It interprets nothing: that is the walk's.

const fs = require('fs');
const path = require('path');
const { sourceProfileFor } = require('./scdSourceProfiles');

const ROW_LINE_REGEX = /^<tr>(.*)<\/tr>$/;
const CELL_REGEX = /<(td|th)>(.*?)<\/\1>/g;
const CODE_SPAN_REGEX = /<code>([^<]*)<\/code>/g;
const FORBIDDEN_CELL_CHARACTER_REGEX = /[<>&]/;
const NOTE_NUMBER_REGEX = /NOTE (\d+)/g;
const NOTE_BLOCK_SEPARATOR_LINE_LIST = Object.freeze(['', '>']);
const TABLE_SKELETON = Object.freeze({ OPEN: '<table>', HEAD_OPEN: '<thead>', HEAD_CLOSE: '</thead>', BODY_OPEN: '<tbody>', BODY_CLOSE: '</tbody>', CLOSE: '</table>' });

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
	const noteLineRegex = new RegExp(sourceProfile.noteLinePatternSource);
	const noteReferenceRegex = new RegExp(sourceProfile.noteReferencePatternSource);
	const trailingNoteReferenceRegex = new RegExp(sourceProfile.clause8DescriptionRule.trailingNoteReferencePatternSource);
	const profileTableByNumber = sourceProfile.tableList.reduce((byNumber, oneTable) => ({ ...byNumber, [oneTable.tableNumber]: oneTable }), {});
	const tableShapeErratumListOf = (tableNumber) => sourceProfile.tableShapeErratumList.filter((oneErratum) => oneErratum.tableNumber === tableNumber);

	// skeletonProblemOf — '' when a table's non-row lines are exactly the skeleton (allowing its declared shape errata), else what departs
	const skeletonProblemOf = ({ tableNumber, nonRowLineList }) => {
		const shapeErratumList = tableShapeErratumListOf(tableNumber);
		const missingLineList = shapeErratumList.filter((oneErratum) => oneErratum.missingLine !== undefined).map((oneErratum) => oneErratum.missingLine);
		const extraBlankLineCount = shapeErratumList.filter((oneErratum) => oneErratum.extraBlankLineCount !== undefined).reduce((total, oneErratum) => total + oneErratum.extraBlankLineCount, 0);
		const expectedLineList = Object.values(TABLE_SKELETON).filter((oneLine) => missingLineList.indexOf(oneLine) === -1);
		const blankLineCount = nonRowLineList.filter((oneLine) => oneLine.text === '').length;
		const markupLineList = nonRowLineList.filter((oneLine) => oneLine.text !== '').map((oneLine) => oneLine.text);
		if (blankLineCount !== extraBlankLineCount) {
			return `Table ${tableNumber} has ${blankLineCount} blank line(s) inside it where ${extraBlankLineCount} is declared${extraBlankLineCount === 0 ? '' : ' (erratum M2: if upstream removed it, retire the erratum)'}`;
		}
		if (markupLineList.join('|') !== expectedLineList.join('|')) {
			return `Table ${tableNumber}'s markup lines are ${JSON.stringify(markupLineList)}, not ${JSON.stringify(expectedLineList)}${missingLineList.length ? ` (a declared erratum removes ${missingLineList.join(', ')}: if upstream restored it, retire the erratum)` : ''}`;
		}
		return '';
	};

	// noteBlockOf — the NOTE lines right after a table (blank and '>' lines between them), up to the first other line:
	// { noteByNumber, endLineIndex } | { refusalText }
	const noteBlockOf = ({ lineList, startLineIndex, tableNumber }) => {
		const noteByNumber = {};
		let lineIndex = startLineIndex;
		while (lineIndex < lineList.length) {
			const lineText = lineList[lineIndex];
			const noteMatch = lineText.match(noteLineRegex);
			if (noteMatch !== null) {
				if (noteByNumber[noteMatch[1]] !== undefined) {
					return refusal(`Table ${tableNumber}'s NOTE block states NOTE ${noteMatch[1]} twice (line ${lineIndex + 1})`);
				}
				noteByNumber[noteMatch[1]] = noteMatch[2];
				lineIndex += 1;
				continue;
			}
			if (NOTE_BLOCK_SEPARATOR_LINE_LIST.indexOf(lineText) === -1) {
				break;
			}
			lineIndex += 1;
		}
		return { noteByNumber, endLineIndex: lineIndex };
	};

	// tablesOf — every captioned table of the source and its NOTE block, read strictly: { tableByNumber } | { refusalText }
	const tablesOf = ({ sourceText }) => {
		const lineList = sourceText.split('\n');
		const tableOpenCount = lineList.filter((oneLine) => oneLine === TABLE_SKELETON.OPEN).length;
		const tableByNumber = {};
		let headingText = '';
		let lineIndex = 0;
		while (lineIndex < lineList.length) {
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
			const nonRowLineList = [];
			const rowEntryList = [];
			while (lineIndex < lineList.length && lineList[lineIndex] !== TABLE_SKELETON.CLOSE) {
				const lineText = lineList[lineIndex];
				if (lineText.startsWith('<tr>')) {
					rowEntryList.push({ lineNumber: lineIndex + 1, rowLine: lineText });
				} else {
					nonRowLineList.push({ lineNumber: lineIndex + 1, text: lineText });
				}
				lineIndex += 1;
			}
			if (lineIndex >= lineList.length) {
				return refusal(`Table ${tableNumber} (line ${captionLineNumber}) has no </table>`);
			}
			nonRowLineList.push({ lineNumber: lineIndex + 1, text: TABLE_SKELETON.CLOSE });
			const skeletonProblem = skeletonProblemOf({ tableNumber, nonRowLineList });
			if (skeletonProblem !== '') {
				return refusal(skeletonProblem);
			}
			const parsedRowList = [];
			for (let rowIndex = 0; rowIndex < rowEntryList.length; rowIndex++) {
				const parsedRow = cellListOf({ ...rowEntryList[rowIndex], tableNumber });
				if (parsedRow.refusalText !== undefined) {
					return parsedRow;
				}
				parsedRowList.push({ ...parsedRow, lineNumber: rowEntryList[rowIndex].lineNumber });
			}
			if (parsedRowList.length === 0 || parsedRowList[0].cellKind !== 'th' || parsedRowList.slice(1).some((oneRow) => oneRow.cellKind !== 'td')) {
				return refusal(`Table ${tableNumber} must have one <th> header row followed by <td> rows`);
			}
			const headerList = parsedRowList[0].cellList;
			if (JSON.stringify(headerList) !== JSON.stringify(profileTable.headerList)) {
				return refusal(`Table ${tableNumber}'s header is ${JSON.stringify(headerList)}, not the profile's ${JSON.stringify(profileTable.headerList)}`);
			}
			const noteBlock = noteBlockOf({ lineList, startLineIndex: lineIndex + 1, tableNumber });
			if (noteBlock.refusalText !== undefined) {
				return noteBlock;
			}
			tableByNumber[tableNumber] = { tableNumber, caption: captionText, captionLineNumber, headingText, headerList, rawRowList: parsedRowList.slice(1), noteByNumber: noteBlock.noteByNumber };
			lineIndex = noteBlock.endLineIndex;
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

	// rowsAddressedOf — each raw row's cells by header, with the row-shape erratum applied: { tableByNumber } | { refusalText }
	const rowsAddressedOf = ({ tableByNumber }) => {
		const usedRowShapeErratumSet = new Set();
		const addressedTableByNumber = {};
		const tableNumberList = Object.keys(tableByNumber).map(Number);
		for (let tableIndex = 0; tableIndex < tableNumberList.length; tableIndex++) {
			const oneTable = tableByNumber[tableNumberList[tableIndex]];
			const rowList = [];
			for (let rowIndex = 0; rowIndex < oneTable.rawRowList.length; rowIndex++) {
				const { cellList, lineNumber } = oneTable.rawRowList[rowIndex];
				const firstCell = cellList[0];
				const rowShapeErratum = sourceProfile.rowShapeErratumList.find((oneErratum) => oneErratum.tableNumber === oneTable.tableNumber && oneErratum.rowFirstCell === firstCell);
				if (cellList.length !== oneTable.headerList.length && rowShapeErratum === undefined) {
					return refusal(`Table ${oneTable.tableNumber} line ${lineNumber} (row '${firstCell}') has ${cellList.length} cells where the header has ${oneTable.headerList.length}, and no erratum declares it`);
				}
				if (rowShapeErratum !== undefined && cellList.length !== rowShapeErratum.cellCount) {
					return refusal(`erratum ${rowShapeErratum.erratumId} declares Table ${oneTable.tableNumber} row '${firstCell}' has ${rowShapeErratum.cellCount} cells, but it has ${cellList.length}: if upstream repaired it, retire the erratum`);
				}
				const presentHeaderList = rowShapeErratum === undefined ? oneTable.headerList : oneTable.headerList.filter((oneHeader) => rowShapeErratum.absentHeaderList.indexOf(oneHeader) === -1);
				if (presentHeaderList.length !== cellList.length) {
					return refusal(`Table ${oneTable.tableNumber} row '${firstCell}' has ${cellList.length} cells for ${presentHeaderList.length} headers (${rowShapeErratum === undefined ? 'no erratum' : `after erratum ${rowShapeErratum.erratumId}`})`);
				}
				if (rowShapeErratum !== undefined) {
					usedRowShapeErratumSet.add(rowShapeErratum);
				}
				const cellByHeader = presentHeaderList.reduce((byHeader, oneHeader, headerIndex) => ({ ...byHeader, [oneHeader]: cellList[headerIndex] }), {});
				rowList.push({ lineNumber, cellByHeader, absentHeaderList: rowShapeErratum === undefined ? [] : rowShapeErratum.absentHeaderList.slice(), erratumIdList: rowShapeErratum === undefined ? [] : [rowShapeErratum.erratumId] });
			}
			const { rawRowList, ...tableDescription } = oneTable;
			addressedTableByNumber[oneTable.tableNumber] = { ...tableDescription, rowList };
		}
		const unusedRowShapeErratum = sourceProfile.rowShapeErratumList.find((oneErratum) => !usedRowShapeErratumSet.has(oneErratum));
		if (unusedRowShapeErratum !== undefined) {
			return refusal(`erratum ${unusedRowShapeErratum.erratumId} declares Table ${unusedRowShapeErratum.tableNumber} row '${unusedRowShapeErratum.rowFirstCell}', which the source no longer has: retire the erratum`);
		}
		return { tableByNumber: addressedTableByNumber };
	};

	const rowOf = ({ oneTable, firstCell }) => oneTable.rowList.find((oneRow) => oneRow.cellByHeader[oneTable.headerList[0]] === firstCell);
	const stampErratum = ({ oneRow, erratumId }) => {
		if (oneRow.erratumIdList.indexOf(erratumId) === -1) {
			oneRow.erratumIdList.push(erratumId);
		}
	};

	// cellPinProblemOf — the cell-text pins (D3 to D6) still hold, each stamped on its row; every empty normative cell is pinned
	const cellPinProblemOf = ({ tableByNumber }) => {
		for (let pinIndex = 0; pinIndex < sourceProfile.cellTextErratumList.length; pinIndex++) {
			const onePin = sourceProfile.cellTextErratumList[pinIndex];
			const matchedRow = rowOf({ oneTable: tableByNumber[onePin.tableNumber], firstCell: onePin.rowFirstCell });
			if (matchedRow === undefined || matchedRow.cellByHeader[onePin.header] !== onePin.cellText) {
				return `erratum ${onePin.erratumId} declares Table ${onePin.tableNumber} row '${onePin.rowFirstCell}' ${onePin.header} is ${JSON.stringify(onePin.cellText)}, which the source no longer says: retire the erratum`;
			}
			stampErratum({ oneRow: matchedRow, erratumId: onePin.erratumId });
		}
		const normativeHeaderList = sourceProfile.emptyNormativeCellRule.headerList;
		const isPinned = ({ tableNumber, firstCell, header }) => sourceProfile.cellTextErratumList.some((onePin) => onePin.tableNumber === tableNumber && onePin.rowFirstCell === firstCell && onePin.header === header);
		const propertyTableList = sourceProfile.tableList.filter((oneTable) => oneTable.tableKind === 'clause5Property').map((oneTable) => tableByNumber[oneTable.tableNumber]);
		for (let tableIndex = 0; tableIndex < propertyTableList.length; tableIndex++) {
			const oneTable = propertyTableList[tableIndex];
			const undeclaredRow = oneTable.rowList.find((oneRow) => normativeHeaderList.some((oneHeader) => oneRow.cellByHeader[oneHeader] === '' && !isPinned({ tableNumber: oneTable.tableNumber, firstCell: oneRow.cellByHeader[oneTable.headerList[0]], header: oneHeader })));
			if (undeclaredRow !== undefined) {
				return `Table ${oneTable.tableNumber} line ${undeclaredRow.lineNumber} (row '${undeclaredRow.cellByHeader[oneTable.headerList[0]]}') has an empty normative cell no D4 pin declares (${normativeHeaderList.join(', ')} are never silently empty)`;
			}
		}
		return '';
	};

	// definitionRuleProblemOf — 8.1: a term defined by SCD has its Clause 5 definition as its Clause 8 Description, unless D8 declares it
	const definitionRuleProblemOf = ({ tableByNumber }) => {
		const pairList = [sourceProfile.classTablePair].concat(sourceProfile.propertyTablePairList, sourceProfile.optionSetList);
		const comparedText = (cellText) => cellText.replace(trailingNoteReferenceRegex, '').trim();
		const usedDeclarationSet = new Set();
		for (let pairIndex = 0; pairIndex < pairList.length; pairIndex++) {
			const { clause5, clause8 } = pairList[pairIndex];
			const clause5Table = tableByNumber[clause5];
			const clause8Table = tableByNumber[clause8];
			for (let rowIndex = 0; rowIndex < clause8Table.rowList.length; rowIndex++) {
				const clause8Row = clause8Table.rowList[rowIndex];
				const clause5Row = clause5Table.rowList[rowIndex];
				if (clause8Row.cellByHeader.Namespace !== sourceProfile.clause8DescriptionRule.namespace || clause5Row === undefined) {
					continue;
				}
				const alias = clause8Row.cellByHeader.Alias;
				const declaration = sourceProfile.definitionMismatchErratumList.find((oneErratum) => oneErratum.tableNumber === clause8 && oneErratum.alias === alias);
				const isMismatched = comparedText(clause5Row.cellByHeader.Definition) !== comparedText(clause8Row.cellByHeader.Description);
				if (isMismatched && declaration === undefined) {
					return `Table ${clause8} '${alias}': its Description is not its Clause 5 definition (Table ${clause5}), as 8.1 says a term defined by SCD has, and no D8 entry declares it`;
				}
				if (!isMismatched && declaration !== undefined) {
					return `erratum ${declaration.erratumId} declares Table ${clause8} '${alias}' Description differs from Table ${clause5}, but the two now agree: retire the erratum`;
				}
				if (declaration !== undefined) {
					usedDeclarationSet.add(declaration);
					stampErratum({ oneRow: clause8Row, erratumId: declaration.erratumId });
				}
			}
		}
		const unusedDeclaration = sourceProfile.definitionMismatchErratumList.find((oneErratum) => !usedDeclarationSet.has(oneErratum));
		return unusedDeclaration === undefined ? '' : `erratum ${unusedDeclaration.erratumId} declares Table ${unusedDeclaration.tableNumber} '${unusedDeclaration.alias}', which no scd row of that table is: retire the erratum`;
	};

	// tableShapePinProblemOf — the table-shape errata that are not skeleton lines (D7: a table lacks a column)
	const tableShapePinProblemOf = ({ tableByNumber }) => {
		const staleHeaderErratum = sourceProfile.tableShapeErratumList.find((oneErratum) => oneErratum.lacksHeader !== undefined && tableByNumber[oneErratum.tableNumber].headerList.indexOf(oneErratum.lacksHeader) !== -1);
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

	// emptyTermCellProblemOf — no cell of a Clause 8 table or the namespace table is empty
	const emptyTermCellProblemOf = ({ tableByNumber }) => {
		const tableNumberList = sourceProfile.tableList.filter((oneTable) => sourceProfile.emptyTermCellRule.tableKindList.indexOf(oneTable.tableKind) !== -1).map((oneTable) => oneTable.tableNumber);
		for (let tableIndex = 0; tableIndex < tableNumberList.length; tableIndex++) {
			const oneTable = tableByNumber[tableNumberList[tableIndex]];
			const emptyRow = oneTable.rowList.find((oneRow) => Object.values(oneRow.cellByHeader).some((cellText) => cellText === ''));
			if (emptyRow !== undefined) {
				const emptyHeader = Object.keys(emptyRow.cellByHeader).find((oneHeader) => emptyRow.cellByHeader[oneHeader] === '');
				return `Table ${oneTable.tableNumber} line ${emptyRow.lineNumber} (row '${emptyRow.cellByHeader[oneTable.headerList[0]]}') has an empty ${emptyHeader} cell; a Clause 8 or namespace-table cell is never empty (no erratum declares one)`;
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
			() => cellPinProblemOf({ tableByNumber }),
			() => definitionRuleProblemOf({ tableByNumber }),
			() => tableShapePinProblemOf({ tableByNumber }),
			() => noteReferenceProblemOf({ tableByNumber }),
			() => noteCitationProblemOf({ tableByNumber }),
			() => emptyTermCellProblemOf({ tableByNumber }),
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
	xLog.status(`[${moduleName}] snapshot ${snapshotKey}: ${Object.keys(tablesRead.tableByNumber).length} captioned tables, ${rowCount} rows`);
	callback('', { tableByNumber: tablesRead.tableByNumber, sourceProfile, snapshotKey, sourceFileName: sourceProfile.sourceFileName });
};

module.exports = { loadSource, loaderFor, moduleName };
