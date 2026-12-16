'use strict';

// Turns one MetaEd text into its constructs: parseMetaEd({ text, sourceFileName }) gives
// { fault, constructList }.
//
// MetaEd is the language the Ed-Fi Alliance writes its model in. What each construct consists of is
// in grammar.json, which follows the Alliance's own MetaEdGrammar.g4. Anything that doesn't fit is a
// fault that names the file and the line; nothing is skipped.

const constructClauses = require('./clauses/constructClauses');
const { readNamespacedName } = require('./clauses/readShapes');
const { runClauses } = require('./clauses/runClauses');
const sharedClauses = require('./clauses/sharedClauses');
const { constructFormsByKeyword } = require('./grammar.json');
const { makeTokenReader } = require('./makeTokenReader');
const propertyListClauses = require('./parseProperties');
const { splitTokens } = require('./splitTokens');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const clauseByName = { ...sharedClauses, ...constructClauses, ...propertyListClauses };

	// Only additions may name a construct of another namespace: the one they add to.
	const readNameFields = ({ name, form, tokenReader }) => {
		if (form.markedBy === 'ADDITIONS') {
			return { extendeeName: name.localName, ...(name.namespaceName ? { extendeeNamespace: name.namespaceName } : {}) };
		}
		if (name.namespaceName) {
			tokenReader.noteFault(`expected additions after ${name.namespaceName}.${name.localName}`);
		}
		return {};
	};

	const readConstruct = (tokenReader) => {
		const found = tokenReader.takeFromTable(constructFormsByKeyword);
		if (!found) {
			tokenReader.noteFault('expected the start of a construct, such as Domain Entity');
			return undefined;
		}
		const name = readNamespacedName(tokenReader);
		const form = found.entry.find(({ markedBy }) => !markedBy || tokenReader.take(markedBy));
		return {
			constructType: form.constructType,
			constructName: name.localName,
			sourceLineNumber: found.token.lineNumber,
			...readNameFields({ name, form, tokenReader }),
			...runClauses({ clauseList: form.clauseList, clauseByName, tokenReader }),
		};
	};

	const parseMetaEd = ({ text, sourceFileName }) => {
		const { fault, tokenList } = splitTokens({ text, sourceFileName });
		if (fault) {
			return { fault };
		}
		const tokenReader = makeTokenReader({ tokenList, sourceFileName });
		const constructList = [];
		do {
			constructList.push(readConstruct(tokenReader));
		} while (!tokenReader.isAtEnd());

		return tokenReader.getFault() ? { fault: tokenReader.getFault() } : { fault: '', constructList };
	};

	return { parseMetaEd };
};

module.exports = moduleFunction({ moduleName });
