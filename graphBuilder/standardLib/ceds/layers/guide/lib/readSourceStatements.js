'use strict';

// What the guide's tables say: cell|<table>|<row's ID>|<column>|<text>. A row's ID is its concept, its class or its property.
// The lines are split here and not by the forge's reader, so a mistake of that reader shows.

const rowIdColumnByTableName = { concept: 'conceptName', class: 'classId', dateProperty: 'propertyId' };

const makeReadSourceStatements =
	({ collectStatements }) =>
	({ fileList }) => {
		const statements = collectStatements();

		const readTable = ({ tableName, fileName, text }) => {
			const [headerLine, ...lineList] = text.trimEnd().split('\n');
			const columnNameList = headerLine.split('\t');
			lineList.forEach((lineText, rowIndex) => {
				const cellList = lineText.split('\t');
				const sourceLocation = `${fileName} line ${rowIndex + 2}`;
				const rowId = cellList[columnNameList.indexOf(rowIdColumnByTableName[tableName])];
				if (cellList.length !== columnNameList.length) {
					statements.faultList.push(`${sourceLocation}: ${cellList.length} cells for ${columnNameList.length} columns`);
				}
				cellList.forEach((cellText, column) =>
					statements.addKey(['cell', tableName, rowId, columnNameList[column], cellText], { sourceLocation })
				);
				statements.addKey(['cell', tableName, rowId, 'rowOrdinal', rowIndex + 1], { sourceLocation });
			});
		};

		fileList.forEach(readTable);
		return statements;
	};

module.exports = makeReadSourceStatements;
