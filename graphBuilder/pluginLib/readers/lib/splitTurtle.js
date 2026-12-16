'use strict';

// Splits Turtle text into tokens: { tokenKind, text, lineNumber }, and { prefix, localName } for a prefixed name.
//
// It knows the part of Turtle 1.1 that publishers' files have used so far. What it doesn't know
// matches no pattern, and is an error that names its line: blank nodes by [ ] or _:, 'single
// quotes', decimals, @base, relative IRIs, escapes in names.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const escapePattern = String.raw`\\(?:[tnrbf"'\\]|u[0-9A-Fa-f]{4}|U(?:000[0-9A-Fa-f]|0010)[0-9A-Fa-f]{4})`;
// a name, a number or a word ends only where none of these follows
const wordGoesOn = String.raw`(?![\w:%\\\u0080-￿-]|\.[\w:%\\\u0080-￿-])`;

const betweenPattern = /(?:\s|#[^\n]*)*/y;
// the order matters: a long string starts like an empty one, and @prefix looks like a language tag
const tokenPatternList = [
	['iri', /<([A-Za-z][A-Za-z0-9+.-]*:[^\s<>"{}|^`\\]*)>/y],
	['string', new RegExp(`"""((?:[^"\\\\]|${escapePattern}|"{1,2}(?!"))*)"""`, 'y')],
	['string', new RegExp(`"(?!"")((?:[^"\\\\\\n\\r]|${escapePattern})*)"`, 'y')],
	['prefixDirective', /@prefix(?=\s)/y],
	['languageTag', /@([A-Za-z]+(?:-[A-Za-z0-9]+)*)/y],
	['datatypeMark', /\^\^/y],
	['integer', new RegExp(`([+-]?[0-9]+)${wordGoesOn}`, 'y')],
	['word', new RegExp(`(a|true|false)${wordGoesOn}`, 'y')],
	['name', new RegExp(`([A-Za-z][\\w-]*):((?:[\\w.-]*[\\w-])?)${wordGoesOn}`, 'y')],
	['mark', /([.;,()])/y],
];

const characterByEscape = { t: '\t', n: '\n', r: '\r', b: '\b', f: '\f', '"': '"', "'": "'", '\\': '\\' };

const unescapeText = (text) =>
	text.replace(/\\(?:u(.{4})|U(.{8})|(.))/g, (whole, fourDigits, eightDigits, letter) =>
		letter ? characterByEscape[letter] : String.fromCodePoint(parseInt(fourDigits || eightDigits, 16)),
	);

const matchAt = ({ pattern, turtleText, position }) => {
	pattern.lastIndex = position;
	return pattern.exec(turtleText);
};

const readToken = ({ turtleText, position }) => {
	for (const [tokenKind, pattern] of tokenPatternList) {
		const tokenMatch = matchAt({ pattern, turtleText, position });
		if (tokenMatch) {
			return { tokenKind, tokenMatch };
		}
	}
	return undefined;
};

const makeToken = ({ tokenKind, tokenMatch, lineNumber }) => {
	if (tokenKind === 'name') {
		return { tokenKind, text: tokenMatch[0], prefix: tokenMatch[1], localName: tokenMatch[2], lineNumber };
	}
	const text = tokenKind === 'string' ? unescapeText(tokenMatch[1]) : tokenMatch[1] || tokenMatch[0];
	return { tokenKind, text, lineNumber };
};

const countLines = (text) => text.split('\n').length - 1;

const moduleFunction =
	({ moduleName } = {}) =>
	({ turtleText }) => {
		const tokenList = [];
		let position = 0;
		let lineNumber = 1;

		const passOver = (text) => {
			position += text.length;
			lineNumber += countLines(text);
		};

		passOver(matchAt({ pattern: betweenPattern, turtleText, position })[0]);
		while (position < turtleText.length) {
			const found = readToken({ turtleText, position });
			if (!found) {
				return { err: `line ${lineNumber}: not in the Turtle this reads: ${JSON.stringify(turtleText.slice(position, position + 40))}` };
			}
			tokenList.push(makeToken({ ...found, lineNumber }));
			passOver(found.tokenMatch[0]);
			passOver(matchAt({ pattern: betweenPattern, turtleText, position })[0]);
		}
		return { err: '', tokenList };
	};

module.exports = moduleFunction({ moduleName });
