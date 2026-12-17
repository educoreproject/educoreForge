'use strict';

// Does every row's record_id recompute from the row alone? The set's own curie_map expands the row's cells, so a reader
// with none of our code can do the same. A row with one author_id is a curated row and its author is the fourth line;
// a row with none is a machine row; several authors cannot be recomputed and are refused.
//
//     recordIdCheckOf({ setText })  ->  { checkedRowCount } or { error }

const crypto = require('crypto');

const rules = require('./layerSetRules.json');
const { parseSssomText } = require('../../../../frameworkLib/sssom/parseSssomText');

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const curieMapLinePattern = /^#  ([A-Za-z_][A-Za-z0-9_]*): (".*")$/;
const recordIdPattern = /\/assertion\/([0-9a-f]{64})\/([0-9a-f]{64})$/;

const recordIdCheckOf = ({ setText }) => {
	const parsed = parseSssomText(setText);
	if (parsed.error) {
		return { error: parsed.error };
	}
	const curieMap = Object.fromEntries(
		parsed.headerLineList
			.map((line) => curieMapLinePattern.exec(line))
			.filter(Boolean)
			.map((matched) => [matched[1], JSON.parse(matched[2])])
	);
	const expand = (cellText) => {
		if (rules.absoluteAddressStartList.some((start) => cellText.startsWith(start))) {
			return cellText;
		}
		const prefix = cellText.slice(0, Math.max(cellText.indexOf(':'), 0));
		const expansion = curieMap[prefix] !== undefined ? curieMap[prefix] : rules.builtInAddressStartByPrefix[prefix];
		return expansion === undefined ? undefined : `${expansion}${cellText.slice(prefix.length + 1)}`;
	};
	for (const [rowIndex, row] of parsed.rowList.entries()) {
		const recordIdMatch = recordIdPattern.exec(row[rules.recordIdColumn] || '');
		const authorList = row.author_id ? row.author_id.split(rules.authorIdSeparator) : [];
		const addressList = [expand(row.subject_id), expand(row.predicate_id), expand(row.object_id), ...(authorList.length === 1 ? authorList : [])];
		if (!recordIdMatch || authorList.length > 1 || addressList.some((address) => address === undefined)) {
			return { error: `row ${rowIndex + 1} (${row.subject_id}) has no record_id that can be recomputed (${JSON.stringify(row[rules.recordIdColumn])}, ${authorList.length} authors)` };
		}
		if (sha256(addressList.join('\n')) !== recordIdMatch[2]) {
			return { error: `row ${rowIndex + 1} (${row.subject_id}): the record_id ${row[rules.recordIdColumn]} does not recompute from the row` };
		}
	}
	return { checkedRowCount: parsed.rowList.length };
};

module.exports = { recordIdCheckOf };
