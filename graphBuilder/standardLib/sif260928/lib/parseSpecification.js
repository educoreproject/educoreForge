'use strict';

// Reads the SIF specification, a spreadsheet saved as tab-separated text:
// parseSpecification({ text, sourceFileName }) gives { fault, fieldList }.
//
// The text has one table for each SIF object: a title, the column names, then a line for each field.
// A title is the name of the spreadsheet's sheet, which is cut at 31 characters, so the object's
// own name must come from the xpath.
//
// What a cell leaves empty is absent from the field. Cells whose exact text the graph must be able
// to give back are kept as they are, under names that end in CellText.

const factsByCharacteristics = require('./characteristics.json');

const columnNameList = ['Name', 'Mandatory', 'Characteristics', 'Type', 'Description', 'XPath', 'CEDS ID', 'Format'];
const columnLine = columnNameList.join('\t');
const titlePattern = /^([^\t]+): Table 1$/;

// --------------------------------------------------
// ONE FIELD

// Only the outer pair of quotes is the spreadsheet's. Doubled quotes inside are left doubled.
const unwrapQuotes = (cellText) => {
	const isQuoted = cellText.length >= 2 && cellText.startsWith('"') && cellText.endsWith('"');
	return { isQuoted, text: isQuoted ? cellText.slice(1, -1) : cellText };
};

const dropEmpty = (fieldByName) =>
	Object.fromEntries(Object.entries(fieldByName).filter(([, found]) => found !== '' && found !== undefined));

const readField = ({ cellList, sourceLineNumber, tableTitle }) => {
	const [name, mandatoryCellText, characteristics, type, descriptionCellText, xpath, cedsIdCellText, format] = cellList;
	const description = unwrapQuotes(descriptionCellText);
	// A Format in quotes is a list of the allowed values. Any other Format is a pattern or a name.
	const allowedValues = unwrapQuotes(format);

	return dropEmpty({
		sourceLineNumber,
		tableTitle,
		name,
		mandatoryCellText,
		characteristics,
		...factsByCharacteristics[characteristics],
		type,
		descriptionCellText,
		descriptionQuoted: description.isQuoted,
		description: description.text.trim(),
		xpath,
		cedsIdCellText,
		cedsElementId: cedsIdCellText && `P${cedsIdCellText}`,
		format,
		codeValueList: allowedValues.isQuoted ? allowedValues.text.split(', ') : undefined,
	});
};

// The graph is made of names and xpaths, and the CEDS ID becomes what SIF itself says of a field.
// So a wrong cell there must stop the run, and not become a wrong node.
const xpathPattern = /^\/[^/\s]+\/[^/\s]+\/\S+$/;
const cedsIdPattern = /^(\d{6})?$/;

const findFieldFault = ({ tableTitle, name, xpath = '', cedsIdCellText = '', characteristics, obligation }) =>
	[
		[!tableTitle, 'a field before the first title'],
		[!name, 'a field without a name'],
		[!xpathPattern.test(xpath), `the XPath "${xpath}" doesn't have a collection, an object and a field`],
		[!cedsIdPattern.test(cedsIdCellText), `the CEDS ID ${cedsIdCellText} isn't six digits`],
		[characteristics && !obligation, `unknown Characteristics ${characteristics}`],
	].find(([isWrong]) => isWrong)?.[1];

// --------------------------------------------------
// THE TEXT

const parseSpecification = ({ text, sourceFileName }) => {
	const fieldList = [];
	let tableTitle;

	for (const [lineIndex, line] of text.split('\r\n').entries()) {
		const sourceLineNumber = lineIndex + 1;
		const title = line.match(titlePattern);
		const cellList = line.split('\t');

		if (title) {
			tableTitle = title[1];
		} else if (line !== '' && line !== columnLine) {
			if (cellList.length !== columnNameList.length) {
				return { fault: `${sourceFileName}, line ${sourceLineNumber}: expected ${columnNameList.length} cells, but found ${cellList.length}` };
			}
			const field = readField({ cellList, sourceLineNumber, tableTitle });
			const fieldFault = findFieldFault(field);
			if (fieldFault) {
				return { fault: `${sourceFileName}, line ${sourceLineNumber}: ${fieldFault}` };
			}
			fieldList.push(field);
		}
	}

	return { fault: '', fieldList };
};

module.exports = { parseSpecification };
