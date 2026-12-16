'use strict';

// What the element sheet says: every filled cell, as a statement or as something left out.
// addSheetStatements({ elementRowList, sourceProfile, say }) gives the option lists and the names of
// our elements, because the structures file says some of them again.

const { entityParts, elementParts } = require('./statementParts');
const omittedKinds = require('./omittedKinds.json');

const addSheetStatements = ({ elementRowList, sourceProfile, say }) => {
	const { columnList, noOptionSetText } = sourceProfile;
	const optionLinesByElementName = new Map();
	const elementNames = new Set();

	const columnsOf = (...carriageList) =>
		columnList
			.map((column, position) => ({ ...column, position }))
			.filter(({ carriage }) => carriageList.includes(carriage));

	const addRow = ({ lineNumber, cellList }) => {
		const trimText = ({ text, columnName }) => {
			const trimmedText = text.trim();
			if (trimmedText !== text) {
				say(['whitespace', lineNumber, columnName, JSON.stringify(text)], { omittedKind: 'whitespaceTrimmed' });
			}
			return trimmedText;
		};
		const readCell = ({ position, columnName }) => trimText({ text: cellList[position], columnName });
		const readOnly = (carriage) => readCell(columnsOf(carriage)[0]);

		if (!cellList[columnsOf('membership')[0].position].trim()) {
			say(['row', lineNumber], { omittedKind: 'outOfScopeRecord' });
			return;
		}

		const entityName = readOnly('identityEntity');
		const elementName = readOnly('identityName');
		const prefix = elementParts({ entityName, category: readOnly('identityCategory'), elementName });
		elementNames.add(elementName);
		say([...entityParts({ entityName }), 'declared']);
		say([...prefix, 'declared']);

		// --------------------------------------------------
		// CELLS WITH ONE TEXT

		const filledCellsOf = (...carriageList) =>
			columnsOf(...carriageList)
				.map((column) => ({ ...column, text: readCell(column) }))
				.filter(({ text }) => text);

		filledCellsOf('text', 'membership', 'identityCategory', 'textList').forEach(({ propertyName, text }) =>
			say([...prefix, propertyName, text]),
		);
		filledCellsOf('description').forEach(({ text }) => say([...prefix, 'description', text]));

		const templateCellList = filledCellsOf('etlTemplate');
		templateCellList.forEach(({ columnName, text }) => say([...prefix, 'etlTemplate', columnName, text]));
		columnsOf('derivedAnyEtlTemplate').forEach((column) => {
			const text = readCell(column);
			const agrees = Boolean(text) === templateCellList.length > 0;
			if (text || !agrees) {
				say([...prefix, column.columnName, text], agrees ? { omittedKind: 'derivedColumn' } : {});
			}
		});

		// Nobody has said what a text in these would mean. No node has it, and so it is lost.
		filledCellsOf('declaredEmpty').forEach(({ position, text }) => say([...prefix, `column ${position + 1}`, text]));

		columnsOf(...Object.keys(omittedKinds.byCarriage))
			.filter(({ position }) => cellList[position].trim())
			.forEach(({ position, carriage }) =>
				say(['cell', lineNumber, position + 1, cellList[position]], { omittedKind: omittedKinds.byCarriage[carriage] }),
			);

		// --------------------------------------------------
		// THE OPTION SET

		const [{ position, columnName }] = columnsOf('optionSet');
		const rawLineList = cellList[position].split('\n');
		if (rawLineList.length > 1 && !rawLineList.at(-1).trim()) {
			rawLineList.pop();
			say(['lastLineFeed', lineNumber, columnName], { omittedKind: 'listTerminator' });
		}
		const lineList = rawLineList.map((text) => trimText({ text, columnName }));
		if (lineList.join() === '') {
			return;
		}
		if (lineList.join() === noOptionSetText) {
			say([...prefix, 'option', noOptionSetText], { omittedKind: 'noOptionSetText' });
			return;
		}
		lineList.forEach((line) => {
			// What is before the first dash is the code. Without a dash, the code is also the name.
			const [code, ...nameParts] = line.split(/\s+-\s+/);
			say([...prefix, 'option', code, nameParts.join(' - ') || code]);
		});
		optionLinesByElementName.set(elementName, [...(optionLinesByElementName.get(elementName) || []), lineList]);
	};

	elementRowList.forEach(addRow);
	return { optionLinesByElementName, elementNames };
};

module.exports = { addSheetStatements };
