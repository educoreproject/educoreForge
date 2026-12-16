'use strict';

// Walks through the tokens of one file, for the functions that know the grammar.
//
// It keeps the first fault. From then on it behaves as if the file had ended: take() finds nothing,
// and expect() gives an empty token. So the grammar functions needn't ask after every word whether
// all is well; whoever made the reader asks once, with getFault().

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const makeTokenReader = ({ tokenList, sourceFileName }) => {
		let position = 0;
		let fault = '';

		const getNext = () => (fault ? undefined : tokenList[position]);
		const isAtEnd = () => getNext() === undefined;

		const noteFault = (what) => {
			if (fault) {
				return;
			}
			const next = getNext();
			fault = next
				? `${sourceFileName}, line ${next.lineNumber}: ${what}, but found ${next.tokenType} ${next.text.slice(0, 60)}`
				: `${sourceFileName}: ${what}, but the file ends`;
		};

		const take = (tokenType) => {
			const next = getNext();
			if (!next || next.tokenType !== tokenType) {
				return undefined;
			}
			position += 1;
			return next;
		};

		const expect = (tokenType) => {
			const token = take(tokenType);
			if (!token) {
				noteFault(`expected ${tokenType}`);
			}
			return token || {};
		};

		// When the next token's type is a name in the table, gives the token and what the table says of it.
		const takeFromTable = (entryByTokenType) => {
			const next = getNext();
			const entry = next && entryByTokenType[next.tokenType];
			return entry && { token: take(next.tokenType), entry };
		};

		return { take, expect, takeFromTable, noteFault, isAtEnd, getFault: () => fault };
	};

	return { makeTokenReader };
};

module.exports = moduleFunction({ moduleName });
