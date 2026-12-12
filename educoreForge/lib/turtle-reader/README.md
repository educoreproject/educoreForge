# turtle-reader

The shared, strict reader for a small subset of Turtle 1.1. Text in, triples out. Every construct outside the subset is refused by name; nothing is skipped and nothing is guessed.

It was built for the EDUcore ontology forge (educoreOntologyForge, Phase 2) to read `educoreOntology.ttl` and `educoreOntologyShapes.ttl`. It began as a byte copy of `forges/pescld/lib/pescldTurtleReader.js`, which stays where it is and is not edited; the steps that extended the copy are in `system/management/zNotesPlansDocs/educoreOntologyForge-121126/PHASE2-report.md`.

## Calling it

```js
const turtleReader = require('<...>/lib/turtle-reader/turtle-reader');
const readResult = turtleReader.readTurtleText({ turtleText, sourceFileName });
if (readResult.refusalText !== undefined) {
	// refuse by name: readResult.refusedConstructName says which construct, readResult.refusalText says where
}
readResult.tripleList.forEach((oneTriple) => { /* ... */ });
```

`readTurtleText` is pure and synchronous: it does no I/O, so it takes no callback. It returns exactly one of these:

| result | when |
|---|---|
| `{ refusalText, refusedConstructName }` | the first construct outside the subset, or the first text that is not Turtle. `refusalText` gives the file, the line, the construct name in brackets and the text near it. `refusedConstructName` is a key of the table below, `malformedTurtle`, or `invalidCall` (absent `turtleText`, or an absent or empty `sourceFileName`: neither has a default). |
| `{ iriByPrefix, tripleList }` | every triple the text states, in source order |

### The triple shape

```
triple   { subjectTerm, predicateIri, objectTerm, lineNumber }
term     { termKind: 'iri', iri }
         { termKind: 'blankNode', blankNodeLabel }
         { termKind: 'literal', lexicalForm, datatypeIri }
         { termKind: 'literal', lexicalForm, datatypeIri, languageTag }
```

- **Every IRI is expanded.** A prefixed name reaches the caller as its full IRI, and so does `a` (`rdf:type`). A caller never sees a CURIE. `iriByPrefix` is returned so a caller can show short names again; it is not needed to read the triples.
- **`subjectTerm` is a term**, not a string, because the subject of a list triple is a blank node.
- **Literals follow RDF 1.1.** A plain string has `datatypeIri` `xsd:string`. A language-tagged string has `rdf:langString` and a `languageTag`, written as in the source. An integer is `xsd:integer` and a boolean `xsd:boolean`, with `lexicalForm` as written (`+5` stays `+5`). `^^` datatypes are expanded like any other IRI.
- **Blank nodes come only from collections.** `( a b )` is read as the RDF list it abbreviates: one blank node per item, `rdf:first` to the item, `rdf:rest` to the next node, and the last `rdf:rest` to `rdf:nil`. An empty collection `( )` is `rdf:nil` and mints no node. Labels are `b0`, `b1`, … in reading order. They are local to one read: two reads of the same text give the same labels, but a label means nothing outside its read.
- **`lineNumber`** is the line on which the triple's object starts. All the triples of one collection carry the line of its `(`.
- **A triple stated twice is listed twice.** RDF graphs are sets, but this reader does not deduplicate. The independent suite asserts that neither ontology file states a triple twice.

`nTriplesLineFor(triple)` restates one triple as a line of N-Triples, and throws by name on a term kind the reader never makes. A caller can use it to diff, to hash, or to hand the triples to another reader. A tagged literal is written with its tag; every other literal is written with its `^^<datatype>`.

## The subset it reads

| construct | form |
|---|---|
| comment | `#` to the end of the line |
| prefix declaration | `@prefix name: <absolute-iri> .` The name is `[A-Za-z][A-Za-z0-9_-]*`. Each prefix is declared once. |
| statement | `subject predicateObjectList .` with `;` between predicates (it may repeat and may end the list) and `,` between objects |
| subject | `<absolute-iri>` or a prefixed name |
| predicate | `a`, `<absolute-iri>` or a prefixed name |
| object | `<absolute-iri>`, a prefixed name, a string literal, an integer, `true`, `false`, or a collection |
| prefixed name | `prefix:local`, where `local` is `[A-Za-z0-9_.-]*` and does not end in `.` |
| IRI reference | `<...>` with a scheme (`https:`, `urn:`, …) and no `\u` escapes |
| string literal | `"..."` on one line, or `"""..."""` across lines. Allowed escapes are `\t \n \r \b \f \" \' \\`, `\uXXXX` and `\UXXXXXXXX`, as long as the escape names a character. A literal may be followed by `@lang-TAG` or `^^datatype` (an IRI or a prefixed name). |
| integer | `[+-]?[0-9]+` |
| collection | `( item … )`. Items are any of the object forms, including nested collections. |

The subset is what the two ontology files use, measured by program (step 9 of `test/test-turtleReader.js`), together with a few forms they do not use. Those forms are the keyword spellings, every string escape, nested collections, IRI predicates and repeated `;`. Each of them is proven against rdflib by a fixture in `test/fixtures/subset/`.

## The refusals

Valid Turtle that this reader declines is refused with the name of its construct. Each one has at least one refusal fixture in `test/fixtures/refusal/`. The construct is on line 3 of each fixture, and the reader must refuse it there by that name; `test-turtleReader.js` prints a line `refusal test [<construct>] <fixture>` for each one. The suite also checks that this table and the reader's `OUTSIDE_SUBSET_TEXT_BY_CONSTRUCT` name the same constructs.

| refusedConstructName | what it refuses | fixtures |
|---|---|---|
| `blankNodeLabel` | a blank node label `_:name`, as subject or object | blankNodeLabelSubject, blankNodeLabelObject |
| `blankNodePropertyList` | `[ … ]` or `[]`, anywhere | blankNodePropertyListObject, anonymousBlankNodeSubject, blankNodeInCollection |
| `collectionSubject` | a collection as a statement subject | collectionSubject |
| `literalSubject` | a string or a number as a statement subject | literalSubject, numericLiteralSubject |
| `baseDirective` | `@base` and `BASE`. No relative IRI is resolved. | baseDirective, sparqlBaseDirective |
| `sparqlPrefixDirective` | `PREFIX name: <iri>` | sparqlPrefixDirective |
| `otherAtDirective` | any `@` directive other than `@prefix`, such as `@version` | versionDirective |
| `rdf12TripleSyntax` | RDF 1.2 `<< … >>`, `<<( … )>>` and `{| … |}` | rdf12TripleTerm, rdf12ReifiedTripleSubject, rdf12Annotation |
| `decimalLiteral` | `1.5`, `.5` | decimalLiteral, decimalLeadingDot |
| `doubleLiteral` | `1e3`, `1.5E-2` | doubleLiteral |
| `singleQuotedString` | `'…'` and `'''…'''` | singleQuotedString, singleQuotedLongString |
| `relativeIri` | an IRI reference with no scheme | relativeIri |
| `iriEscape` | `\u` or `\U` inside `<…>` | iriEscape |
| `prefixedNameBeyondSubset` | a prefixed name with an escape, `%`-encoding, a colon in the local part, a dot in the prefix, a non-ASCII character, or the empty prefix `:name` | prefixedNameLocalEscape, prefixedNamePercent, prefixedNameColonInLocal, prefixedNameNonAscii, prefixedNameDotInPrefix, prefixedNameEmptyPrefixUsed |
| `emptyPrefix` | `@prefix : <…> .` | emptyPrefix |
| `prefixRedeclared` | a prefix declared a second time, even to the same IRI | prefixRedeclared |

Text that is not Turtle at all is refused as `malformedTurtle`, with what was expected. That covers an undeclared prefix, an unclosed string, IRI or collection, a short string that spans a line, an unknown escape, a `\u` escape that names a surrogate, and any token where the grammar wants another. A read that stops without naming a reason is itself refused as `malformedTurtle`, so the reader cannot return a silently shortened triple list.

## The proof

- `node lib/turtle-reader/test/test-turtleReader.js` checks the subset, the triple shape, every refusal and the construct census. Every check is paired with a planted fault ("twin") that has been seen to fail.
- `node lib/turtle-reader/test/test-turtleReaderIndependent.js` checks each ontology file, and each subset fixture, against rdflib (via `lib/rdf-independent-check`'s environment), triple for triple. The comparison uses graph isomorphism, so it does not depend on blank-node labels and does not hide a difference carried by blank nodes. The suite header explains how. If rdflib cannot be had, the verdict is UNMEASURED and the suite fails.

`test/fixtures/ontology/` holds copies of the two ontology files, used only by these tests. The authoritative copies stay in the educore project. `SHA256SUMS` records which text was proven, and a fixture that does not match it fails both suites by name.
