'use strict';

// Cuts a MetaEd text into tokens: splitTokens({ text, sourceFileName }) gives { fault, tokenList }.
//
// A token is { tokenType, text, lineNumber }. The names of the types, and the words in
// keywords.json, are those of Ed-Fi's own grammar, BaseLexer.g4. A line end means no more than a space.

const textByKeyword = require('./keywords.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const keywordByText = Object.fromEntries(Object.entries(textByKeyword).map(([keyword, text]) => [text, keyword]));

	// The longest comes first, so that 'is optional collection' isn't taken for 'is optional'.
	const longestFirst = Object.values(textByKeyword).sort((left, right) => right.length - left.length);

	// The first form that fits is taken. A decimal comes before the sign and the whole number it starts with.
	const tokenFormList = [
		{ tokenType: 'SKIPPED', pattern: /[ \t\r\n]+|\/\/[^\n]*/y },
		{ tokenType: 'TEXT', pattern: /"[^"]*(?:""[^"]*)*"/y, clean: (found) => found.slice(1, -1).replace(/""/g, '"') },
		{ tokenType: 'METAED_ID', pattern: /\[\d+(?:-\d+)?\]/y, clean: (found) => found.slice(1, -1) },
		{ tokenType: 'KEYWORD', pattern: new RegExp(`(?:${longestFirst.join('|')})(?![A-Za-z0-9])`, 'y') },
		{ tokenType: 'ID', pattern: /[A-Z][A-Za-z0-9]*/y },
		{ tokenType: 'DECIMAL_VALUE', pattern: /-?(?:0|[1-9][0-9]*)\.[0-9]*/y },
		{ tokenType: 'UNSIGNED_INT', pattern: /0|[1-9][0-9]*/y },
		{ tokenType: 'POS_SIGN', pattern: /\+/y },
		{ tokenType: 'NEG_SIGN', pattern: /-/y },
		{ tokenType: 'PERIOD', pattern: /\./y },
	];

	const findToken = ({ text, position }) => {
		for (const { tokenType, pattern, clean } of tokenFormList) {
			pattern.lastIndex = position;
			const match = pattern.exec(text);
			if (match) {
				const [found] = match;
				return {
					found,
					tokenType: tokenType === 'KEYWORD' ? keywordByText[found] : tokenType,
					text: clean ? clean(found) : found,
				};
			}
		}
		return undefined;
	};

	const splitTokens = ({ text, sourceFileName }) => {
		const tokenList = [];
		let position = 0;
		let lineNumber = 1;

		while (position < text.length) {
			const token = findToken({ text, position });
			if (!token) {
				const unknownText = text.slice(position, position + 60).split('\n')[0];
				return { fault: `${sourceFileName}, line ${lineNumber}: no MetaEd word starts with ${unknownText}` };
			}
			if (token.tokenType !== 'SKIPPED') {
				tokenList.push({ tokenType: token.tokenType, text: token.text, lineNumber });
			}
			position += token.found.length;
			lineNumber += token.found.split('\n').length - 1;
		}

		return { fault: '', tokenList };
	};

	return { splitTokens };
};

module.exports = moduleFunction({ moduleName });
