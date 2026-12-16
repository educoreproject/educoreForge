'use strict';

// Finds each table of the document with its heading, its caption and the notes printed below it.
// It doesn't look inside the rows.
//
//     <p align="center"><strong>Table 5—Colours</strong></p>
//     <table> … </table>
//     > **NOTE 1**—Printed below the table.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const headingPattern = /^#{2,4} (.+)$/;
const captionPattern = /^<p align="center"><strong>Table (\d+)—([^<]*)<\/strong><\/p>$/;
const noteLinePattern = /^> \*\*NOTE (\d+)\*\*—(.*)$/;
const markupLineList = ['<thead>', '</thead>', '<tbody>', '</tbody>', ''];

const moduleFunction =
	({ moduleName } = {}) =>
	({ sourceText }) => {
		const tableList = [];
		const faultList = [];
		let headingText = '';
		let caption = null;
		let openTable = null;
		let lastTable = null;

		const readTableLine = ({ lineText, lineNumber }) => {
			if (lineText === '</table>') {
				lastTable = openTable;
				openTable = null;
			} else if (lineText.startsWith('<tr>')) {
				openTable.rowLineList.push({ lineNumber, lineText });
			} else if (!markupLineList.includes(lineText)) {
				faultList.push(`line ${lineNumber}: unknown line in Table ${openTable.tableNumber}: ${lineText}`);
			}
		};

		const readNoteLine = ({ lineText, lineNumber }) => {
			const [, noteNumber, noteText] = lineText.match(noteLinePattern) || [];
			if (noteNumber) {
				lastTable.noteList.push({ lineNumber, noteNumber, noteText });
			} else if (lineText !== '>') {
				faultList.push(`line ${lineNumber}: unknown note below Table ${lastTable.tableNumber}: ${lineText}`);
			}
		};

		const readDocumentLine = ({ lineText, lineNumber }) => {
			if (lineText.trim().startsWith('<table')) {
				openTable = { ...caption, headingText, lineNumber, rowLineList: [], noteList: [] };
				if (!caption) {
					faultList.push(`line ${lineNumber}: a table without a caption`);
				}
				tableList.push(openTable);
				caption = null;
				return;
			}
			if (lastTable && lineText.startsWith('>')) {
				readNoteLine({ lineText, lineNumber });
				return;
			}
			if (lineText !== '') {
				lastTable = null;
			}
			const [, foundHeading] = lineText.match(headingPattern) || [];
			const [, tableNumber, captionText] = lineText.match(captionPattern) || [];
			headingText = foundHeading || headingText;
			caption = tableNumber ? { tableNumber: Number(tableNumber), caption: captionText } : caption;
		};

		sourceText.split('\n').forEach((lineText, lineIndex) => {
			const readLine = openTable ? readTableLine : readDocumentLine;
			readLine({ lineText, lineNumber: lineIndex + 1 });
		});

		if (openTable) {
			faultList.push(`line ${openTable.lineNumber}: Table ${openTable.tableNumber} has no end`);
		}
		return { tableList, faultList };
	};

module.exports = moduleFunction({ moduleName });
