'use strict';

// Cuts a MetaEd text into words, quoted texts and the IDs in brackets: splitUnits({ text }) gives
// [{ kind, text, lineNumber }]. A character that can start none of these is a unit of the kind unknown.

const unitPattern =
	/(?<skipped>\s+|\/\/[^\n]*)|"(?<prose>[^"]*(?:""[^"]*)*)"|\[(?<metaEdId>\d+(?:-\d+)?)\]|(?<word>[\w.+-]+)|(?<unknown>[^])/g;

const splitUnits = ({ text }) => {
	let lineNumber = 1;
	const unitList = [];
	for (const match of text.matchAll(unitPattern)) {
		const [kind, found] = Object.entries(match.groups).find(([, part]) => part !== undefined);
		if (kind !== 'skipped') {
			unitList.push({ kind, text: kind === 'prose' ? found.replace(/""/g, '"') : found, lineNumber });
		}
		lineNumber += match[0].split('\n').length - 1;
	}
	return unitList;
};

module.exports = { splitUnits };
