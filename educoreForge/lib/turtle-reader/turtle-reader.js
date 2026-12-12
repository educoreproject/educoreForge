'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// turtle-reader.js — the shared, strict reader for a small subset of Turtle 1.1 (educoreOntologyForge Phase 2). It began as a
// byte copy of forges/pescld/lib/pescldTurtleReader.js (which stays where it is, unedited) and was extended in proven steps;
// README.md lists the subset, the returned shape and every refusal. The tree carries no RDF library: the reader implements the
// subset its callers' files use and REFUSES by name everything outside it. It never skips and never guesses.
//
// PURE: text in, triples out. readTurtleText({ turtleText, sourceFileName }) returns one of
//   { refusalText }                       the first construct outside the subset, with file, line and the text near it
//   { iriByPrefix, tripleList }           every triple the text states, in source order
// A triple is { subjectTerm, predicateIri, objectTerm, lineNumber } and a term is one of
//   { termKind: 'iri', iri }                                    prefixed names arrive EXPANDED; a caller never sees a CURIE
//   { termKind: 'blankNode', blankNodeLabel }                   minted 'b0', 'b1', ... in reading order, local to one read
//   { termKind: 'literal', lexicalForm, datatypeIri }           RDF 1.1: a plain string's datatype is xsd:string
//   { termKind: 'literal', lexicalForm, datatypeIri, languageTag }   a tagged string's datatype is rdf:langString

const PREFIXED_NAME_RE = /^[A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_.-]*[A-Za-z0-9_-]|^[A-Za-z][A-Za-z0-9_-]*:/;
const LANGUAGE_TAG_RE = /^@[A-Za-z]+(-[A-Za-z0-9]+)*/;
const INTEGER_RE = /^[+-]?[0-9]+/;
const STRING_ESCAPE_BY_CHAR = Object.freeze({ t: '\t', n: '\n', r: '\r', '"': '"', "'": "'", '\\': '\\', b: '\b', f: '\f' });

// the IRIs the Turtle grammar itself implies (Turtle 1.1 §2.4 'a', §2.5.2 numbers and booleans, §2.8 collections; RDF 1.1 §3.3)
const IMPLIED_IRI_BY_NAME = Object.freeze({
	rdfType: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
	rdfFirst: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#first',
	rdfRest: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#rest',
	rdfNil: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#nil',
	rdfLangString: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#langString',
	xsdString: 'http://www.w3.org/2001/XMLSchema#string',
	xsdInteger: 'http://www.w3.org/2001/XMLSchema#integer',
	xsdBoolean: 'http://www.w3.org/2001/XMLSchema#boolean',
});

// THE REFUSALS. Valid Turtle this reader declines is refused by the NAME of its construct (README.md lists each with its
// test); text that is not Turtle at all is refused as 'malformedTurtle' with what was expected. Either way nothing is skipped.
const OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT = Object.freeze({
	blankNodeLabel: 'a blank node label (_:name)',
	blankNodePropertyList: 'a blank node property list or anonymous blank node ([ ... ] or [])',
	collectionSubject: 'a collection as a statement subject',
	literalSubject: 'a literal as a statement subject',
	baseDirective: 'a base directive (@base or BASE): this reader resolves no relative IRI',
	sparqlPrefixDirective: 'a SPARQL-style PREFIX directive',
	otherAtDirective: 'an @-directive other than @prefix (for example @version)',
	rdf12TripleSyntax: 'RDF 1.2 triple-term, reified-triple or annotation syntax (<< ... >>, {| ... |})',
	decimalLiteral: 'a decimal number (1.5, .5)',
	doubleLiteral: 'a double number (1e3, 1.5E-2)',
	singleQuotedString: "a single-quoted string ('...' or '''...''')",
	relativeIri: 'a relative IRI reference: this reader resolves none, so every IRI must carry its scheme',
	iriEscape: 'a \\u or \\U escape inside an IRI reference',
	prefixedNameBeyondSubset: 'a prefixed name using a character outside A-Z a-z 0-9 _ - and an inner . (an escape, %-encoding, a colon in the local part, a dot in the prefix, a non-ASCII character, or the empty prefix)',
	emptyPrefix: 'a declaration of the empty prefix (@prefix : <...>)',
	prefixRedeclared: 'a prefix declared a second time (even to the same IRI)',
});
// an absolute IRI starts with a scheme (RFC 3987 / RFC 3986 section 3.1)
const IRI_SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]*:/;
// what a prefixed name might look like if it were not limited to this subset: matched only after PREFIXED_NAME_RE fails, or
// just after it succeeds, to tell a name this reader declines from text that is no name at all
const BROADER_PREFIXED_NAME_START_RE = /^([A-Za-z\u0080-\uFFFF][\w.\u0080-\uFFFF-]*)?:/;
const NAME_CONTINUES_RE = /^([\w:%\\\u0080-\uFFFF-]|\.[\w:%\\\u0080-\uFFFF-])/;
const DOUBLE_RE = /^[+-]?([0-9]+\.[0-9]*[eE][+-]?[0-9]+|\.[0-9]+[eE][+-]?[0-9]+|[0-9]+[eE][+-]?[0-9]+)/;
const DECIMAL_RE = /^[+-]?[0-9]*\.[0-9]+/;
// constructs refused wherever a term may start (subject, object, collection item)
const REFUSED_TERM_START_RULE_LIST = Object.freeze([
	{ startPattern: /^<</, constructName: 'rdf12TripleSyntax' },
	{ startPattern: /^_:/, constructName: 'blankNodeLabel' },
	{ startPattern: /^\[/, constructName: 'blankNodePropertyList' },
	{ startPattern: /^'/, constructName: 'singleQuotedString' },
	{ startPattern: DOUBLE_RE, constructName: 'doubleLiteral' },
	{ startPattern: DECIMAL_RE, constructName: 'decimalLiteral' },
]);
// constructs refused where a statement or directive may start
const REFUSED_STATEMENT_START_RULE_LIST = Object.freeze([
	{ startPattern: /^@base\b/, constructName: 'baseDirective' },
	{ startPattern: /^BASE\s/i, constructName: 'baseDirective' },
	{ startPattern: /^PREFIX\s/i, constructName: 'sparqlPrefixDirective' },
	{ startPattern: /^@(?!prefix\b)/, constructName: 'otherAtDirective' },
	{ startPattern: /^\(/, constructName: 'collectionSubject' },
	{ startPattern: /^("|'|[+-]?[0-9.])/, constructName: 'literalSubject' },
]);

// readTurtleText({ turtleText, sourceFileName }) → { refusalText, refusedConstructName } | { iriByPrefix, tripleList }
const readTurtleText = ({ turtleText, sourceFileName } = {}) => {
	if (typeof turtleText !== 'string' || typeof sourceFileName !== 'string' || sourceFileName === '') {
		return {
			refusalText: `${moduleName} REFUSED: [invalidCall] readTurtleText needs turtleText (a string; got ${typeof turtleText}) and sourceFileName (a non-empty string; got ${JSON.stringify(sourceFileName)}). Neither has a default.`,
			refusedConstructName: 'invalidCall',
		};
	}
	let cursor = 0;
	let refusalText;
	let refusedConstructName;
	const refuse = ({ constructName, what }) => {
		if (refusalText === undefined) {
			refusedConstructName = constructName;
			refusalText = `${moduleName} REFUSED: '${sourceFileName}' line ${lineNumberAt(cursor)}: [${constructName}] ${what} (near ${JSON.stringify(turtleText.slice(cursor, cursor + 30))})`;
		}
		return undefined;
	};
	const fail = (what) => refuse({ constructName: 'malformedTurtle', what });
	const refuseConstruct = (constructName) => refuse({ constructName, what: `outside this reader's subset: ${OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT[constructName]}` });
	// refusedRuleAt — the first rule of a list whose start pattern matches at the cursor, or undefined
	const refusedRuleAt = (ruleList) => ruleList.find((oneRule) => oneRule.startPattern.test(turtleText.slice(cursor, cursor + 16)));
	const lineNumberAt = (offset) => turtleText.slice(0, offset).split('\n').length;
	const skipSpace = () => {
		while (cursor < turtleText.length) {
			if (/\s/.test(turtleText[cursor])) {
				cursor += 1;
			} else if (turtleText[cursor] === '#') {
				const lineEnd = turtleText.indexOf('\n', cursor);
				cursor = lineEnd === -1 ? turtleText.length : lineEnd + 1;
			} else {
				return;
			}
		}
	};
	const isAt = (tokenText) => turtleText.startsWith(tokenText, cursor);
	// isKeywordAt — 'a', 'true', 'false' are keywords only where no name continues them ('a:x', 'true:y', 'atom' are names)
	const isKeywordAt = (keywordText) => isAt(keywordText) && !NAME_CONTINUES_RE.test(turtleText.slice(cursor + keywordText.length, cursor + keywordText.length + 2));
	const expect = (tokenText) => {
		skipSpace();
		if (!isAt(tokenText)) {
			return fail(`expected '${tokenText}'`);
		}
		cursor += tokenText.length;
		return true;
	};

	const iriByPrefix = {};
	const tripleList = [];
	let blankNodeCount = 0;
	const mintBlankNode = () => {
		const blankNodeTerm = { termKind: 'blankNode', blankNodeLabel: `b${blankNodeCount}` };
		blankNodeCount += 1;
		return blankNodeTerm;
	};
	const iriTermFor = (iri) => ({ termKind: 'iri', iri });

	const readIriText = () => {
		const closeIndex = turtleText.indexOf('>', cursor);
		if (closeIndex !== -1 && /\\[uU]/.test(turtleText.slice(cursor + 1, closeIndex))) {
			return refuseConstruct('iriEscape');
		}
		if (closeIndex === -1 || /[\s<"{}|^`\\]/.test(turtleText.slice(cursor + 1, closeIndex))) {
			return fail('an IRI reference does not close cleanly');
		}
		const iriText = turtleText.slice(cursor + 1, closeIndex);
		if (!IRI_SCHEME_RE.test(iriText)) {
			return refuseConstruct('relativeIri');
		}
		cursor = closeIndex + 1;
		return iriText;
	};
	// readPrefixedNameIri — a prefixed name, EXPANDED against the prefixes declared so far
	const readPrefixedNameIri = () => {
		const nameMatch = turtleText.slice(cursor).match(PREFIXED_NAME_RE);
		if (nameMatch === null) {
			return BROADER_PREFIXED_NAME_START_RE.test(turtleText.slice(cursor, cursor + 200)) ? refuseConstruct('prefixedNameBeyondSubset') : fail('expected an IRI, a prefixed name or a literal');
		}
		if (NAME_CONTINUES_RE.test(turtleText.slice(cursor + nameMatch[0].length, cursor + nameMatch[0].length + 2))) {
			return refuseConstruct('prefixedNameBeyondSubset');
		}
		const colonIndex = nameMatch[0].indexOf(':');
		const prefixName = nameMatch[0].slice(0, colonIndex);
		if (!Object.prototype.hasOwnProperty.call(iriByPrefix, prefixName)) {
			return fail(`the prefix '${prefixName}:' is not declared`);
		}
		cursor += nameMatch[0].length;
		return iriByPrefix[prefixName] + nameMatch[0].slice(colonIndex + 1);
	};
	// readIriOrPrefixedName — the one place an IRI is read in either spelling
	const readIriOrPrefixedName = () => (isAt('<') ? readIriText() : readPrefixedNameIri());

	const readStringBody = () => {
		const quoteText = isAt('"""') ? '"""' : '"';
		cursor += quoteText.length;
		let literalText = '';
		while (cursor < turtleText.length) {
			if (isAt(quoteText)) {
				cursor += quoteText.length;
				return literalText;
			}
			const oneChar = turtleText[cursor];
			if (oneChar === '\\') {
				const escapedChar = turtleText[cursor + 1];
				if (escapedChar === 'u' || escapedChar === 'U') {
					const hexLength = escapedChar === 'u' ? 4 : 8;
					const hexText = turtleText.slice(cursor + 2, cursor + 2 + hexLength);
					if (!/^[0-9A-Fa-f]+$/.test(hexText) || hexText.length !== hexLength) {
						return fail('a \\u escape is malformed');
					}
					const codePoint = parseInt(hexText, 16);
					if ((codePoint >= 0xd800 && codePoint <= 0xdfff) || codePoint > 0x10ffff) {
						return fail('a \\u escape names no character (a surrogate or a code point beyond U+10FFFF)');
					}
					literalText += String.fromCodePoint(codePoint);
					cursor += 2 + hexLength;
					continue;
				}
				if (STRING_ESCAPE_BY_CHAR[escapedChar] === undefined) {
					return fail(`unknown string escape '\\${escapedChar}'`);
				}
				literalText += STRING_ESCAPE_BY_CHAR[escapedChar];
				cursor += 2;
				continue;
			}
			if (quoteText === '"' && oneChar === '\n') {
				return fail('a short string spans a line');
			}
			literalText += oneChar;
			cursor += 1;
		}
		return fail('a string literal is not closed');
	};
	const readLiteral = () => {
		const lexicalForm = readStringBody();
		if (lexicalForm === undefined) {
			return undefined;
		}
		const languageMatch = turtleText.slice(cursor).match(LANGUAGE_TAG_RE);
		if (languageMatch !== null) {
			cursor += languageMatch[0].length;
			return { termKind: 'literal', lexicalForm, datatypeIri: IMPLIED_IRI_BY_NAME.rdfLangString, languageTag: languageMatch[0].slice(1) };
		}
		if (isAt('^^')) {
			cursor += 2;
			const datatypeIri = readIriOrPrefixedName();
			return datatypeIri === undefined ? undefined : { termKind: 'literal', lexicalForm, datatypeIri };
		}
		return { termKind: 'literal', lexicalForm, datatypeIri: IMPLIED_IRI_BY_NAME.xsdString };
	};

	// readCollection — ( item ... ) as the RDF list it abbreviates: one minted blank node per item, rdf:first to the item,
	// rdf:rest to the next node, the last rdf:rest to rdf:nil. An empty collection IS rdf:nil and mints nothing.
	let readObject; // declared ahead: a collection's items are objects
	const readCollection = () => {
		const lineNumber = lineNumberAt(cursor);
		cursor += 1;
		const itemTermList = [];
		skipSpace();
		while (!isAt(')')) {
			if (cursor >= turtleText.length) {
				return fail('a collection is not closed');
			}
			const oneItemTerm = readObject();
			if (oneItemTerm === undefined) {
				return undefined;
			}
			itemTermList.push(oneItemTerm);
			skipSpace();
		}
		cursor += 1;
		if (!itemTermList.length) {
			return iriTermFor(IMPLIED_IRI_BY_NAME.rdfNil);
		}
		const listNodeTermList = itemTermList.map(() => mintBlankNode());
		itemTermList.forEach((oneItemTerm, itemIndex) => {
			const listNodeTerm = listNodeTermList[itemIndex];
			const restTerm = itemIndex + 1 < listNodeTermList.length ? listNodeTermList[itemIndex + 1] : iriTermFor(IMPLIED_IRI_BY_NAME.rdfNil);
			tripleList.push({ subjectTerm: listNodeTerm, predicateIri: IMPLIED_IRI_BY_NAME.rdfFirst, objectTerm: oneItemTerm, lineNumber });
			tripleList.push({ subjectTerm: listNodeTerm, predicateIri: IMPLIED_IRI_BY_NAME.rdfRest, objectTerm: restTerm, lineNumber });
		});
		return listNodeTermList[0];
	};

	readObject = () => {
		skipSpace();
		const refusedTermRule = refusedRuleAt(REFUSED_TERM_START_RULE_LIST);
		if (refusedTermRule !== undefined) {
			return refuseConstruct(refusedTermRule.constructName);
		}
		if (isAt('<')) {
			const iri = readIriText();
			return iri === undefined ? undefined : iriTermFor(iri);
		}
		if (isAt('"')) {
			return readLiteral();
		}
		if (isAt('(')) {
			return readCollection();
		}
		const integerMatch = turtleText.slice(cursor).match(INTEGER_RE);
		if (integerMatch !== null && !/[A-Za-z:]/.test(turtleText[cursor + integerMatch[0].length] || '')) {
			cursor += integerMatch[0].length;
			return { termKind: 'literal', lexicalForm: integerMatch[0], datatypeIri: IMPLIED_IRI_BY_NAME.xsdInteger };
		}
		const booleanText = ['true', 'false'].find((keywordText) => isKeywordAt(keywordText));
		if (booleanText !== undefined) {
			const lexicalForm = booleanText;
			cursor += lexicalForm.length;
			return { termKind: 'literal', lexicalForm, datatypeIri: IMPLIED_IRI_BY_NAME.xsdBoolean };
		}
		const iri = readPrefixedNameIri();
		return iri === undefined ? undefined : iriTermFor(iri);
	};

	// readPredicateObjectList — predicate objectList ( ';' predicate objectList )* for one subject, pushing each triple
	const readPredicateObjectList = ({ subjectTerm }) => {
		for (;;) {
			skipSpace();
			if (isAt('.')) {
				return true;
			}
			let predicateIri;
			if (isKeywordAt('a')) {
				cursor += 1;
				predicateIri = IMPLIED_IRI_BY_NAME.rdfType;
			} else {
				predicateIri = readIriOrPrefixedName();
				if (predicateIri === undefined) {
					return undefined;
				}
			}
			for (;;) {
				skipSpace();
				const lineNumber = lineNumberAt(cursor);
				const objectTerm = readObject();
				if (objectTerm === undefined) {
					return undefined;
				}
				tripleList.push({ subjectTerm, predicateIri, objectTerm, lineNumber });
				skipSpace();
				if (isAt('{|')) {
					return refuseConstruct('rdf12TripleSyntax');
				}
				if (!isAt(',')) {
					break;
				}
				cursor += 1;
			}
			skipSpace();
			if (!isAt(';')) {
				return true;
			}
			// Turtle 1.1 [7]: ';' may repeat, and may end the list ('; .')
			while (isAt(';')) {
				cursor += 1;
				skipSpace();
			}
		}
	};

	for (;;) {
		skipSpace();
		if (cursor >= turtleText.length || refusalText !== undefined) {
			break;
		}
		if (isAt('@prefix')) {
			cursor += 7;
			skipSpace();
			const prefixMatch = turtleText.slice(cursor).match(/^([A-Za-z][A-Za-z0-9_-]*)?:/);
			if (prefixMatch === null) {
				if (BROADER_PREFIXED_NAME_START_RE.test(turtleText.slice(cursor, cursor + 200))) {
					refuseConstruct('prefixedNameBeyondSubset');
				} else {
					fail('a @prefix directive names no prefix');
				}
				break;
			}
			if (prefixMatch[1] === undefined) {
				refuseConstruct('emptyPrefix');
				break;
			}
			if (Object.prototype.hasOwnProperty.call(iriByPrefix, prefixMatch[1])) {
				refuseConstruct('prefixRedeclared');
				break;
			}
			cursor += prefixMatch[0].length;
			skipSpace();
			if (!isAt('<')) {
				fail('a @prefix directive names no IRI reference');
				break;
			}
			const prefixIri = readIriText();
			if (prefixIri === undefined || expect('.') === undefined) {
				break;
			}
			iriByPrefix[prefixMatch[1]] = prefixIri;
			continue;
		}
		// a subject is an <iri> or a prefixed name (the ontology writes edc:Meaning); anything else is refused by name
		const refusedStartRule = refusedRuleAt(REFUSED_TERM_START_RULE_LIST.concat(REFUSED_STATEMENT_START_RULE_LIST));
		if (refusedStartRule !== undefined) {
			refuseConstruct(refusedStartRule.constructName);
			break;
		}
		if (!isAt('<') && turtleText.slice(cursor).match(PREFIXED_NAME_RE) === null && !BROADER_PREFIXED_NAME_START_RE.test(turtleText.slice(cursor, cursor + 200))) {
			fail('a statement subject is neither an IRI reference nor a prefixed name');
			break;
		}
		const subjectIri = readIriOrPrefixedName();
		if (subjectIri === undefined || readPredicateObjectList({ subjectTerm: iriTermFor(subjectIri) }) === undefined || expect('.') === undefined) {
			break;
		}
	}
	// every early break above follows a refusal; a break with none would return a silently truncated read, so it is refused here
	if (refusalText === undefined && cursor < turtleText.length) {
		fail('the reader stopped before the end of the text without naming why (a reader fault, not a Turtle one)');
	}
	if (refusalText !== undefined) {
		return { refusalText, refusedConstructName };
	}
	return { iriByPrefix, tripleList };
};

// nTriplesLineFor(triple) → one N-Triples line (W3C RDF 1.1 N-Triples), the restatement a caller can diff or hand to another
// reader. A literal always carries its datatype except a tagged one (whose datatype rdf:langString N-Triples does not write).
const N_TRIPLES_ESCAPE_BY_CHAR = Object.freeze({ '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r' });
const N_TRIPLES_WRITER_BY_TERM_KIND = Object.freeze({
	iri: (oneTerm) => `<${oneTerm.iri}>`,
	blankNode: (oneTerm) => `_:${oneTerm.blankNodeLabel}`,
	literal: (oneTerm) => {
		const quotedText = `"${oneTerm.lexicalForm.replace(/[\\"\n\r]/g, (oneChar) => N_TRIPLES_ESCAPE_BY_CHAR[oneChar])}"`;
		return oneTerm.languageTag !== undefined ? `${quotedText}@${oneTerm.languageTag}` : `${quotedText}^^<${oneTerm.datatypeIri}>`;
	},
});
// a term of a kind this module never makes is a caller's fault, and is thrown by name rather than written as something else
const nTriplesTermFor = (oneTerm) => {
	const termWriter = oneTerm !== null && typeof oneTerm === 'object' ? N_TRIPLES_WRITER_BY_TERM_KIND[oneTerm.termKind] : undefined;
	if (termWriter === undefined) {
		throw new Error(`${moduleName}.nTriplesLineFor: a term of kind '${oneTerm && oneTerm.termKind}' is not one of: ${Object.keys(N_TRIPLES_WRITER_BY_TERM_KIND).join(', ')}`);
	}
	return termWriter(oneTerm);
};
const nTriplesLineFor = (oneTriple) => `${nTriplesTermFor(oneTriple.subjectTerm)} <${oneTriple.predicateIri}> ${nTriplesTermFor(oneTriple.objectTerm)} .`;

module.exports = { readTurtleText, nTriplesLineFor, moduleName, IMPLIED_IRI_BY_NAME, OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT };
