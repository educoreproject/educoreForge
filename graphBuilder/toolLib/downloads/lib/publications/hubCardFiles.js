'use strict';

// The card download of each hub release: cards in, file texts out. No store, no graph, no clock.
//
//     hubCardFilesOf({ hubList: [{ standardKey, cardList }], heldStandardKeyList })
//       ->  { hubFileList: [{ standardKey, hubSegment, hubReleaseSegment, hubName, hubVersion, cardCount, csvText, jsonLdText }] }  or  { fault }
//
// A hub is a standard whose base block holds cards; a card is a HubReference node's properties, as the forge wrote them. Each column is read from the card, never composed;
// an absent field is an empty cell. The rows are sorted by meaning address, the releases by their folder. Ported from the
// old lib/layer-registry/hubCardPublication.js, whose bytes it keeps.

const rules = require('./hubCardRules.json');

const meaningAddressPattern = new RegExp(rules.meaningAddressPattern);
const columnNameList = rules.cardColumnList.map(({ columnName }) => columnName);
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const jsonLdContext = {
	...rules.jsonLdPrefixByName,
	...rules.jsonLdTermByColumnName,
	...Object.fromEntries(
		columnNameList
			.filter((columnName) => columnName !== rules.jsonLdIdColumnName && !(columnName in rules.jsonLdTermByColumnName))
			.map((columnName) => [columnName, `${rules.jsonLdOtherColumnPrefix}:${columnName}`])
	),
};

const cellTextOf = (fieldValue) =>
	fieldValue === undefined || fieldValue === null ? '' : Array.isArray(fieldValue) ? fieldValue.join(rules.multivalueSeparator) : String(fieldValue);

// RFC 4180: a cell holding a comma, a quote or a line break is quoted, its quotes doubled.
const csvCellOf = (cellText) => (/[",\r\n]/.test(cellText) ? `"${cellText.replace(/"/g, '""')}"` : cellText);

const rowOfCard = (card) =>
	Object.fromEntries(
		rules.cardColumnList.map(({ columnName, fieldNameList }) => {
			const fieldName = fieldNameList.find((name) => cellTextOf(card[name]) !== '');
			return [columnName, fieldName === undefined ? '' : cellTextOf(card[fieldName])];
		})
	);

const filesOfRelease = ({ release, rowList }) => {
	const sortedRowList = [...rowList].sort((a, b) => byCodePoint(a.meaningUri, b.meaningUri));
	const csvLineList = [columnNameList.join(','), ...sortedRowList.map((row) => columnNameList.map((columnName) => csvCellOf(row[columnName])).join(','))];
	const graphList = sortedRowList.map((row) => ({
		'@id': row[rules.jsonLdIdColumnName],
		...Object.fromEntries(columnNameList.filter((columnName) => columnName !== rules.jsonLdIdColumnName && row[columnName] !== '').map((columnName) => [columnName, row[columnName]])),
	}));
	return {
		...release,
		cardCount: sortedRowList.length,
		csvText: `${csvLineList.join('\r\n')}\r\n`,
		jsonLdText: `${JSON.stringify({ '@context': jsonLdContext, '@graph': graphList }, null, '\t')}\n`,
	};
};

const hubCardFilesOf = ({ hubList, heldStandardKeyList }) => {
	if (!Array.isArray(hubList) || hubList.length === 0) {
		return { fault: 'there are no hub cards' };
	}
	const releaseByName = new Map();
	for (const { standardKey, cardList } of hubList) {
		if (heldStandardKeyList.includes(standardKey)) {
			return { fault: `the hub ${standardKey} is held back (it is on the licence-hold list), and so are its cards` };
		}
		for (const card of cardList) {
			const addressMatch = meaningAddressPattern.exec(card.uri || '');
			if (!addressMatch) {
				return { fault: `the card ${JSON.stringify(card.uri)} of ${standardKey} has no meaning address` };
			}
			const { hubSegment, hubReleaseSegment } = addressMatch.groups;
			const releaseName = `${hubSegment}/${hubReleaseSegment}`;
			if (!releaseByName.has(releaseName)) {
				releaseByName.set(releaseName, { release: { standardKey, hubSegment, hubReleaseSegment, hubName: cellTextOf(card.hubName), hubVersion: cellTextOf(card.hubVersion) }, rowList: [] });
			}
			if (releaseByName.get(releaseName).release.standardKey !== standardKey) {
				return { fault: `the hub release ${releaseName} has cards in two standards, ${releaseByName.get(releaseName).release.standardKey} and ${standardKey}` };
			}
			releaseByName.get(releaseName).rowList.push(rowOfCard(card));
		}
	}
	const hubFileList = [...releaseByName.keys()].sort(byCodePoint).map((releaseName) => filesOfRelease(releaseByName.get(releaseName)));
	return { hubFileList };
};

module.exports = { hubCardFilesOf, hubCardLabel: rules.hubCardLabel };
