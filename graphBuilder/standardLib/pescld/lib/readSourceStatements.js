'use strict';

// What the CSV files say, as statements:
//
//     shape|<stableId>|<column>|<text>                  property|<stableId>|<column>|<text>
//     shape|<stableId>|termIri|<iri>                    property|<stableId>|inFile|<file>
//     value|<stableId>|<text>|…                         with what its list is, and what holds that
//     node|<stableId>|<role>|<label>|<parentId>|<owner>
//
// The rows are read here and not merged by the forge's reader, so a mistake of that reader shows.

const noText = '(nothing)';

const makeReadSourceStatements = ({ collectStatements, sourceProfile, rootStableId }) => {
	const { shapeColumnList, profileColumnList, listConstraintType, knownConflictList, curiePattern } = sourceProfile;
	const curieExpression = new RegExp(curiePattern);

	const shapeStableId = (shapeID) => `pescld:shape/${shapeID}`;
	const propertyStableId = ({ shapeID, propertyID }) => `${shapeStableId(shapeID)}/${propertyID.trim()}`;
	const listStableId = ({ shapeID, propertyID }) => `pescld:picklist/${shapeID}/${propertyID.trim()}`;

	return ({ shapeFile, namespaceFile, metadataFile, profileFileList }) => {
		const statements = collectStatements();
		const namespaceIriByPrefix = Object.fromEntries(namespaceFile.rowList.map(({ cellList: [prefix, iri] }) => [prefix, iri]));

		const expandCurie = (text) => {
			const [, prefix, localName] = text.match(curieExpression) || [];
			return namespaceIriByPrefix[prefix] ? `${namespaceIriByPrefix[prefix]}${localName}` : undefined;
		};

		const trimText = ({ rawText, sourceFileName, lineNumber, columnName }) => {
			const text = rawText.trim();
			if (text !== rawText) {
				statements.addKey(['space', sourceFileName, lineNumber, columnName, rawText], { omittedKind: 'spaceAroundText' });
			}
			return text;
		};

		// --------------------------------------------------
		// SHAPES

		const readShape = ({ sourceFileName, lineNumber, cellByHeader }) => {
			const { shapeID, ...otherCells } = cellByHeader;
			const stableId = shapeStableId(shapeID);
			const sourceLocation = `${sourceFileName} line ${lineNumber}`;
			statements.addKey(['node', stableId, 'DmeClass', 'PescLdShape', rootStableId, rootStableId], { sourceLocation });

			Object.entries(otherCells).forEach(([columnName, rawText]) => {
				const { carriage } = shapeColumnList.find((column) => column.columnName === columnName) || {};
				const text = trimText({ rawText, sourceFileName, lineNumber, columnName });
				if (text !== '') {
					statements.addKey(['shape', stableId, columnName, text], { sourceLocation });
				}
				if (carriage === 'termCurie' && expandCurie(text)) {
					statements.addKey(['shape', stableId, 'termIri', expandCurie(text)], { sourceLocation });
				}
			});
		};

		// --------------------------------------------------
		// THE CELLS OF A PROPERTY, BY WHAT THEIR COLUMN HOLDS

		const addText = ({ add, column: { columnName, dmeTextPropertyName }, text }) => {
			if (text === '') {
				return;
			}
			add(columnName, text);
			if (dmeTextPropertyName) {
				add(dmeTextPropertyName, text);
			}
		};

		const addTerm = ({ add, column: { columnName }, text }) => {
			add(columnName, text);
			add('termIri', expandCurie(text));
		};

		const splitLines = (cell) =>
			cell.rawText === '' ? [] : cell.rawText.split('\n').map((lineText) => trimText({ ...cell, rawText: lineText }));

		const addLines = ({ add, column: { columnName }, cell }) =>
			splitLines(cell).forEach((lineText) => add(columnName, lineText));

		const addReference = ({ add, column: { columnName }, text }) => {
			if (text !== '') {
				add(columnName, shapeStableId(text));
			}
		};

		// the values a property allows, each with the list it is in
		const addValues = ({ cell, row: { cellByHeader }, sourceLocation }) => {
			const stableId = listStableId(cellByHeader);
			const ownerStableId = propertyStableId(cellByHeader);
			const listName = cellByHeader.propertyLabel.trim() || undefined;
			const valueList = splitLines(cell);
			[...new Set(valueList)].forEach((value) => {
				const valueStableId = `${stableId}/${value}`;
				const repeatCount = valueList.filter((otherValue) => otherValue === value).length;
				const listPartList = [stableId, 'DmeOptionSet', 'PescLdPicklist', ownerStableId, ownerStableId, listName];
				statements.addOnce(
					['value', value, valueStableId, 'DmeOptionValue', 'PescLdPicklistValue', stableId, stableId, ...listPartList],
					{ sourceLocation }
				);
				if (repeatCount > 1) {
					statements.addOnce(['valueRepeated', valueStableId, repeatCount], { sourceLocation });
				}
				if (expandCurie(value)) {
					statements.addOnce(['valueTerm', valueStableId, value, expandCurie(value)], { sourceLocation });
				}
			});
		};

		const addConstraint = ({ add, column: { columnName }, cell, row, sourceLocation }) => {
			const constraintType = row.cellByHeader.valueConstraintType.trim();
			if (constraintType !== '' && cell.rawText === '') {
				add(columnName, noText);
			} else if (constraintType === listConstraintType) {
				addValues({ cell, row, sourceLocation });
			} else if (cell.rawText !== '') {
				add(columnName, trimText(cell));
			}
		};

		const addRowNumber = ({ cell: { rawText, sourceFileName, lineNumber } }) => {
			if (rawText !== '') {
				statements.addKey(['rowNumber', sourceFileName, lineNumber, rawText], { omittedKind: 'rowNumber' });
			}
		};

		const addByCarriage = {
			notCarried: addRowNumber,
			ownerIdentity: () => {},
			crossRefLines: addLines,
			byConstraintType: addConstraint,
			identityAndTermCurie: (request) => addTerm({ ...request, text: trimText(request.cell) }),
			shapeReference: (request) => addReference({ ...request, text: trimText(request.cell) }),
		};
		// a name, a text, a yes or no, and a column the profile doesn't know
		const addPlain = (request) => addText({ ...request, text: trimText(request.cell) });

		const readProperty = (row) => {
			const { sourceFileName, lineNumber, cellByHeader } = row;
			const stableId = propertyStableId(cellByHeader);
			const ownerStableId = shapeStableId(cellByHeader.shapeID);
			const sourceLocation = `${sourceFileName} line ${lineNumber}`;
			const add = (columnName, text) => statements.addOnce(['property', stableId, columnName, text], { sourceLocation });

			statements.addOnce(['node', stableId, 'DmeProperty', 'PescLdProperty', ownerStableId, ownerStableId], { sourceLocation });
			statements.addKey(['property', stableId, 'inFile', sourceFileName], { sourceLocation });
			Object.entries(cellByHeader).forEach(([columnName, rawText]) => {
				const column = profileColumnList.find((known) => known.columnName === columnName) || { columnName };
				const addCell = addByCarriage[column.carriage] || addPlain;
				addCell({ add, column, cell: { rawText, sourceFileName, lineNumber, columnName }, row, sourceLocation });
			});
		};

		// --------------------------------------------------
		// WHERE THE FILES DIFFER, the text that the profile takes

		const addConflict = ({ shapeID, propertyID, columnName, resolvedCellText }) => {
			const stableId = propertyStableId({ shapeID, propertyID });
			const saidList = profileFileList
				.flatMap(({ rowList }) => rowList)
				.filter(({ cellByHeader }) => propertyStableId(cellByHeader) === stableId)
				.map(({ sourceFileName, cellByHeader }) => [sourceFileName, cellByHeader[columnName].trim()]);
			if (new Set(saidList.map(([, text]) => text)).size > 1) {
				statements.addKey(['differs', stableId, columnName, resolvedCellText, JSON.stringify(Object.fromEntries(saidList))]);
			}
		};

		// --------------------------------------------------
		// THE FILES

		namespaceFile.rowList.forEach(({ cellList }) => statements.addKey(['namespace', ...cellList], { omittedKind: 'namespaceRow' }));
		// about.csv has no header row: its first line is data too
		[metadataFile.headerList, ...metadataFile.rowList.map(({ cellList }) => cellList)].forEach((cellList) =>
			statements.addKey(['package', ...cellList], { omittedKind: 'packageRow' })
		);
		shapeFile.rowList.forEach(readShape);
		profileFileList.forEach(({ rowList }) => rowList.forEach(readProperty));
		knownConflictList.forEach(addConflict);
		return statements;
	};
};

module.exports = makeReadSourceStatements;
