'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdTableLoader.js — the H2 loader for the SCD forge bundle (odite P1): the ONE place the source enters the forge, so the one place
// it refuses. The framework has already verified the file against SHA256SUMS. This loader reads the Markdown's captioned HTML tables
// with a STRICT reader of exactly the subset the source uses, and refuses by name anything outside it:
//   - a caption the profile does not list, a caption twice, a profile table the source lacks, a <table> with no caption;
//   - a caption text or a header row that departs from the profile;
//   - any line of a table other than <table> <thead> <tbody> </thead> </tbody> </table> and one-line <tr>…</tr> rows, in that order;
//   - a cell holding anything but text and <code>…</code> (no other tag, no entity: '&' is never decoded, so it is refused);
//   - a row whose cell count is not the header's, unless a row-shape erratum declares that exact row and count.
// Errata are SELF-RETIRING: a declared erratum the source no longer shows is refused, naming it, so the list cannot outlive its
// reason (scdSourceProfile.json; README_ERRATA.md). It returns every table's cells VERBATIM, addressed by header, each row with its
// line number and the errata that apply to it. It interprets nothing: that is the walk's.

const fs = require('fs');
const path = require('path');
const declaredSourceProfile = require('./scdSourceProfile.json');

const ROW_LINE_REGEX = /^<tr>(.*)<\/tr>$/;
const CELL_REGEX = /<(td|th)>(.*?)<\/\1>/g;
const CODE_SPAN_REGEX = /<code>([^<]*)<\/code>/g;
const FORBIDDEN_CELL_CHARACTER_REGEX = /[<>&]/;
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

// loaderFor — the loader over a source profile. The bundle uses the declared profile (scdSourceProfile.json); a test hands a profile
// with an erratum removed, to show the strict reader then refuses the real source (the errata are what make it accept)
const loaderFor = ({ sourceProfile }) => {
	const captionRegex = new RegExp(sourceProfile.captionPatternSource);
	const profileTableByNumber = sourceProfile.tableList.reduce((byNumber, oneTable) => ({ ...byNumber, [oneTable.tableNumber]: oneTable }), {});
	const tableShapeErratumListOf = (tableNumber) => sourceProfile.tableShapeErratumList.filter((oneErratum) => oneErratum.tableNumber === tableNumber);

	// skeletonProblemOf — '' when a table's non-row lines are exactly the skeleton (allowing the table's declared shape errata), else what departs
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

	// tablesOf — every captioned table of the source, read strictly: { tableByNumber } | { refusalText }
	const tablesOf = ({ sourceText }) => {
		const lineList = sourceText.split('\n');
		const tableOpenCount = lineList.filter((oneLine) => oneLine === TABLE_SKELETON.OPEN).length;
		const tableByNumber = {};
		let lineIndex = 0;
		while (lineIndex < lineList.length) {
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
			tableByNumber[tableNumber] = { tableNumber, caption: captionText, captionLineNumber, headerList, rawRowList: parsedRowList.slice(1) };
			lineIndex += 1;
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

	// rowsAddressedOf — each raw row's cells by header, with the row-shape and cell-text errata applied and checked: { tableByNumber } | { refusalText }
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
				const erratumIdList = [rowShapeErratum === undefined ? [] : [rowShapeErratum.erratumId], sourceProfile.cellTextErratumList.filter((oneErratum) => oneErratum.tableNumber === oneTable.tableNumber && oneErratum.rowFirstCell === firstCell).map((oneErratum) => oneErratum.erratumId)]
					.flat()
					.filter((erratumId, idIndex, idList) => idList.indexOf(erratumId) === idIndex);
				rowList.push({ lineNumber, cellByHeader, absentHeaderList: rowShapeErratum === undefined ? [] : rowShapeErratum.absentHeaderList.slice(), erratumIdList });
			}
			addressedTableByNumber[oneTable.tableNumber] = { tableNumber: oneTable.tableNumber, caption: oneTable.caption, headerList: oneTable.headerList, rowList };
		}
		const unusedRowShapeErratum = sourceProfile.rowShapeErratumList.find((oneErratum) => !usedRowShapeErratumSet.has(oneErratum));
		if (unusedRowShapeErratum !== undefined) {
			return refusal(`erratum ${unusedRowShapeErratum.erratumId} declares Table ${unusedRowShapeErratum.tableNumber} row '${unusedRowShapeErratum.rowFirstCell}', which the source no longer has: retire the erratum`);
		}
		const staleCellTextErratum = sourceProfile.cellTextErratumList.find((oneErratum) => {
			const oneTable = addressedTableByNumber[oneErratum.tableNumber];
			const matchedRow = oneTable.rowList.find((oneRow) => oneRow.cellByHeader[oneTable.headerList[0]] === oneErratum.rowFirstCell);
			return matchedRow === undefined || matchedRow.cellByHeader[oneErratum.header] !== oneErratum.cellText;
		});
		if (staleCellTextErratum !== undefined) {
			return refusal(`erratum ${staleCellTextErratum.erratumId} declares Table ${staleCellTextErratum.tableNumber} row '${staleCellTextErratum.rowFirstCell}' ${staleCellTextErratum.header} is ${JSON.stringify(staleCellTextErratum.cellText)}, which the source no longer says: retire the erratum`);
		}
		const staleHeaderErratum = sourceProfile.tableShapeErratumList.find((oneErratum) => oneErratum.lacksHeader !== undefined && addressedTableByNumber[oneErratum.tableNumber].headerList.indexOf(oneErratum.lacksHeader) !== -1);
		if (staleHeaderErratum !== undefined) {
			return refusal(`erratum ${staleHeaderErratum.erratumId} declares Table ${staleHeaderErratum.tableNumber} lacks a '${staleHeaderErratum.lacksHeader}' column, which it now has: retire the erratum`);
		}
		return { tableByNumber: addressedTableByNumber };
	};

	// loadSource — the H2 load: { sourcePath, additionalSourceInputPathByName, xLog }, callback(errString, loaded)
	const loadSource = ({ sourcePath, additionalSourceInputPathByName, xLog }, callback) => {
		if (path.basename(sourcePath) !== sourceProfile.sourceFileName || !fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) {
			callback(`${moduleName} REFUSED: sourcePath '${sourcePath}' is not the profile's source file '${sourceProfile.sourceFileName}' (parserDescriptor.ini sourceFile)`);
			return;
		}
		const tablesRead = tablesOf({ sourceText: fs.readFileSync(sourcePath, 'utf8') });
		if (tablesRead.refusalText !== undefined) {
			callback(tablesRead.refusalText);
			return;
		}
		const rowsRead = rowsAddressedOf({ tableByNumber: tablesRead.tableByNumber });
		if (rowsRead.refusalText !== undefined) {
			callback(rowsRead.refusalText);
			return;
		}
		const rowCount = Object.values(rowsRead.tableByNumber).reduce((total, oneTable) => total + oneTable.rowList.length, 0);
		xLog.status(`[${moduleName}] ${Object.keys(rowsRead.tableByNumber).length} captioned tables, ${rowCount} rows`);
		callback('', { tableByNumber: rowsRead.tableByNumber, sourceFileName: sourceProfile.sourceFileName });
	};

	// readTables — the source text, read strictly and addressed by header: { tableByNumber } | { refusalText }
	const readTables = ({ sourceText }) => {
		const tablesRead = tablesOf({ sourceText });
		return tablesRead.refusalText !== undefined ? tablesRead : rowsAddressedOf({ tableByNumber: tablesRead.tableByNumber });
	};

	return { loadSource, readTables };
};

const declaredLoader = loaderFor({ sourceProfile: declaredSourceProfile });

module.exports = { loadSource: declaredLoader.loadSource, readTables: declaredLoader.readTables, loaderFor, moduleName };
