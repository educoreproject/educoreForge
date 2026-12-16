'use strict';

// Turns the tokens of a Turtle text into its statements, in the order of the text.
//
// A collection ( a b ) is short for a linked list, and is given as one: a blank node for each item,
// with rdf:first and rdf:rest. Its statements come before the statement that uses it.

const splitTurtle = require('./splitTurtle');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const rdfNamespace = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const xsdNamespace = 'http://www.w3.org/2001/XMLSchema#';

const makeIri = (iri) => ({ termKind: 'iri', iri });
const makeLiteral = (lexicalForm, datatypeIri) => ({ termKind: 'literal', lexicalForm, datatypeIri });

const moduleFunction =
	({ moduleName } = {}) =>
	({ turtleText }) => {
		const { err: splitError, tokenList } = splitTurtle({ turtleText });
		if (splitError) {
			return { err: splitError };
		}

		const statementList = [];
		const iriByPrefix = {};
		const endToken = { tokenKind: 'end', text: 'the end of the file', lineNumber: turtleText.split('\n').length };
		let position = 0;
		let blankNodeCount = 0;
		let err = '';

		// Reading goes on after the first fault only until the caller looks at err. The first one counts.
		const refuse = (token, expected) => {
			err = err || `line ${token.lineNumber}: expected ${expected}, found ${token.text}`;
		};
		const seeToken = () => tokenList[position] || endToken;
		const takeToken = () => {
			const token = seeToken();
			position += 1;
			return token;
		};
		const isMark = (token, text) => token.tokenKind === 'mark' && token.text === text;
		const takeMark = (text) => {
			const token = takeToken();
			if (!isMark(token, text)) {
				refuse(token, text);
			}
		};

		// --------------------------------------------------
		// TERMS

		const readIri = () => {
			const token = takeToken();
			if (token.tokenKind === 'iri') {
				return token.text;
			}
			if (token.tokenKind !== 'name') {
				refuse(token, 'an IRI or a prefixed name');
				return '';
			}
			if (!Object.hasOwn(iriByPrefix, token.prefix)) {
				refuse(token, 'a declared prefix');
				return '';
			}
			return `${iriByPrefix[token.prefix]}${token.localName}`;
		};

		const readString = () => {
			const { text } = takeToken();
			const { tokenKind } = seeToken();
			if (tokenKind === 'languageTag') {
				return { ...makeLiteral(text, `${rdfNamespace}langString`), languageTag: takeToken().text };
			}
			if (tokenKind === 'datatypeMark') {
				takeToken();
				return makeLiteral(text, readIri());
			}
			return makeLiteral(text, `${xsdNamespace}string`);
		};

		const readCollection = () => {
			const { lineNumber } = takeToken();
			const itemList = [];
			while (!err && !isMark(seeToken(), ')')) {
				itemList.push(readObject());
			}
			takeMark(')');

			const listNodeList = itemList.map((item, index) => ({ termKind: 'blankNode', blankNodeLabel: `b${blankNodeCount + index}` }));
			blankNodeCount += itemList.length;
			const endOfList = makeIri(`${rdfNamespace}nil`);
			itemList.forEach((item, index) => {
				const subjectTerm = listNodeList[index];
				const restOfList = listNodeList[index + 1] || endOfList;
				statementList.push({ subjectTerm, predicateIri: `${rdfNamespace}first`, objectTerm: item, lineNumber });
				statementList.push({ subjectTerm, predicateIri: `${rdfNamespace}rest`, objectTerm: restOfList, lineNumber });
			});
			return listNodeList[0] || endOfList;
		};

		const readObject = () => {
			const token = seeToken();
			if (token.tokenKind === 'string') {
				return readString();
			}
			if (isMark(token, '(')) {
				return readCollection();
			}
			if (token.tokenKind === 'integer') {
				return makeLiteral(takeToken().text, `${xsdNamespace}integer`);
			}
			if (token.tokenKind === 'word' && token.text !== 'a') {
				return makeLiteral(takeToken().text, `${xsdNamespace}boolean`);
			}
			return makeIri(readIri());
		};

		// --------------------------------------------------
		// STATEMENTS

		const readPrefix = () => {
			takeToken();
			const nameToken = takeToken();
			if (nameToken.tokenKind !== 'name' || nameToken.localName) {
				refuse(nameToken, 'a prefix');
			}
			if (Object.hasOwn(iriByPrefix, nameToken.prefix)) {
				refuse(nameToken, 'a prefix not declared before');
			}
			const iriToken = takeToken();
			if (iriToken.tokenKind !== 'iri') {
				refuse(iriToken, 'an IRI');
			}
			takeMark('.');
			iriByPrefix[nameToken.prefix] = iriToken.text;
		};

		const readPredicate = () => {
			const token = seeToken();
			if (token.tokenKind === 'word' && token.text === 'a') {
				takeToken();
				return `${rdfNamespace}type`;
			}
			return readIri();
		};

		const readObjectList = ({ subjectTerm, predicateIri }) => {
			do {
				const { lineNumber } = seeToken();
				const objectTerm = readObject();
				statementList.push({ subjectTerm, predicateIri, objectTerm, lineNumber });
			} while (!err && isMark(seeToken(), ',') && takeToken());
		};

		const readStatements = () => {
			const subjectTerm = makeIri(readIri());
			do {
				readObjectList({ subjectTerm, predicateIri: readPredicate() });
				// a semicolon may be repeated, and may stand before the full stop
				while (isMark(seeToken(), ';')) {
					takeToken();
				}
			} while (!err && !isMark(seeToken(), '.') && isMark(tokenList[position - 1], ';'));
			takeMark('.');
		};

		while (!err && position < tokenList.length) {
			if (seeToken().tokenKind === 'prefixDirective') {
				readPrefix();
			} else {
				readStatements();
			}
		}
		return err ? { err } : { err: '', iriByPrefix, statementList };
	};

module.exports = moduleFunction({ moduleName });
