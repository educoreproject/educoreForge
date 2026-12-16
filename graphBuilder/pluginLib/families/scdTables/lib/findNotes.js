'use strict';

// The notes of a table as a node carries them, so that "See NOTE 3" has its answer beside it:
//
//     NOTE 3—The text of the note.

// a citation in another form, such as "See NOTES 3 and 4", whose numbers listCitedNumbers doesn't find
const hasUnreadCitation = (text) => /NOTE(?! \d)/.test(text);

const listCitedNumbers = (text) => [...text.matchAll(/NOTE (\d+)/g)].map(([, noteNumber]) => noteNumber);

const findNotes = ({ table, noteNumberList }) => {
	const { tableNumber, noteTextByNumber } = table;
	const missingNumberList = noteNumberList.filter((noteNumber) => noteTextByNumber[noteNumber] === undefined);
	const referencedNotes = noteNumberList.map((noteNumber) => `NOTE ${noteNumber}—${noteTextByNumber[noteNumber]}`).join('\n');
	return {
		noteProperties: referencedNotes ? { referencedNotes } : {},
		faultList: missingNumberList.map((noteNumber) => `Table ${tableNumber} has no NOTE ${noteNumber}`),
	};
};

module.exports = { findNotes, hasUnreadCitation, listCitedNumbers };
