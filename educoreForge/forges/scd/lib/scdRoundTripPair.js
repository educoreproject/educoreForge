'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdRoundTripPair.js — H4 for the SCD forge bundle (odite P1; DESIGN-scdForge-113026.md §6 as amended). A SOURCE-side canonicalizer
// and a GRAPH-side emitter held apart on purpose. The canonicalizer reads only the snapshot's Markdown, with its OWN reader of
// captions, rows, NOTE lines and headings (it shares no code with scdTableLoader.js or scdWalk.js). It derives the Clause 5 / Clause 8
// pairing from the Clause 8 captions themselves ("(Table n)"). From the snapshot's profile it reads ONLY what the source cannot say
// (AMENDMENT 1 item 1; listed in README_ValidationCertificate.md):
//   - the source file name;
//   - which table numbers are the class, property, option-set and namespace tables, and which table is not carried;
//   - each property table's owning class and each option set's owning property;
//   - the row-shape errata (which cell of a short row is absent).
// The emitter reads only the materialized graph. Every value is part of its statement KEY, so the harness's key-only diff is also a
// value diff:
//   cell|<table>|<row>|<header>|<cell text>          every present cell of Tables 1 to 9, 11 and 12 to 20; <row> is the row's first
//                                                    cell (Ref, alias or prefix); an empty cell is ''
//   caption|<table>|<caption>                        the captions of Tables 5 and 7 (the Option Set names)
//   heading|<table>|<heading>                        the heading Tables 5 and 7 sit under (the Option Sets' sectionHeading)
//   note|<table>|<n>|<text>                          a NOTE a definition of that table refers to ("See NOTE n")
//   structure|class|<Class>                          a Table 1 row                      (graph: HAS_CLASS from the root)
//   structure|property|<Class>|<alias>               a property-table row               (graph: HAS_PROPERTY)
//   structure|optionSet|<Class>|<alias>              a declared Option Set              (graph: HAS_OPTION_SET)
//   structure|optionValue|<Class>|<alias>|<value>    an Option Set's row                (graph: HAS_VALUE)
//   structure|namespace|<prefix>                     a Table 11 row                     (graph: HAS_SUPPORT from the root)
//   structure|termNamespace|<table>|<alias>|<prefix> a Clause 8 row's Namespace cell    (graph: REFERENCES, locator termNamespace)
// Explicitly omitted, each statement naming its kind: Table 10 and its NOTEs (namespaces "suitable for" application profiles, not the
// identifiers of SCD's terms); a NOTE no definition refers to; every caption but 5 and 7. A cell an erratum declares absent (D1, D2)
// is not a statement on either side.

const fs = require('fs');
const path = require('path');
const { sourceProfileFor, sourceProfileForKey } = require('./scdSourceProfiles');

const ROOT_ROLE = 'DmeStandardRoot';
// layers the source states nothing about, excluded BY ROLE so the exclusion is a stated decision; any other unknown role faults
const NOT_SOURCE_ROLE_LIST = Object.freeze(['DmeEmbedText', 'HubReference', 'HubDefinition']);
const NO_IRI_CELL_TEXT = '—';
const CAPTION_REGEX = /^<p align="center"><strong>Table (\d+)—([^<]*)<\/strong><\/p>$/;
const CLAUSE8_PAIRING_REGEX = /\(Table (\d+)\)$/;
const HEADING_REGEX = /^#{2,4} (.+)$/;
const NOTE_LINE_REGEX = /^> \*\*NOTE (\d+)\*\*—(.*)$/;
const NOTE_REFERENCE_REGEX = /See (NOTE \d+(?: and NOTE \d+)*)/;
const NOTE_NUMBER_REGEX = /NOTE (\d+)/g;
const GRAPH_NOTE_LINE_REGEX = /^NOTE (\d+)—(.*)$/;
const SOURCE_TABLES_REGEX = /^Table (\d+)(?:, Table (\d+))?$/;
const TERM_NAMESPACE_LOCATOR = 'termNamespace';

const OMITTED_KIND = Object.freeze({
	SUITABLE_NAMESPACE_TABLE: 'suitableNamespaceTable',
	UNREFERENCED_NOTE: 'unreferencedNote',
	TABLE_CAPTION: 'tableCaption',
});
const OMITTED_KIND_PROPERTY_NAME = 'omittedKind';
const OMITTED_TEXT_PROPERTY_NAME = 'text';
const omitted = (kind, extra) => ({ explicitlyOmitted: true, [OMITTED_KIND_PROPERTY_NAME]: kind, ...(extra || {}) });

// the graph property that restates each header's cell, per table kind (Table 11's Namespace cell is the namespace node's name)
const GRAPH_PROPERTY_NAME_BY_HEADER = Object.freeze({
	Ref: 'clauseRef',
	'Class (type)': 'name',
	Property: 'name',
	'Concept/Property': 'name',
	Concept: 'name',
	Definition: 'description',
	'Range Includes': 'rangeIncludes',
	'Ord.': 'ordinality',
	'Card.': 'cardinality',
	Domain: 'domain',
	Alias: 'name',
	IRI: 'termIri',
	Namespace: 'termNamespace',
	Description: 'termDescription',
	'SCD annotation': 'scdAnnotation',
});
const NAMESPACE_TABLE_GRAPH_PROPERTY_NAME_BY_HEADER = Object.freeze({ Namespace: 'name', 'Namespace IRI': 'namespaceIri', Standard: 'namespaceStandard' });
const NO_TERM_HEADER_LIST = Object.freeze(['IRI', 'Namespace']);
const cellStatementOf = ({ tableNumber, rowText, header, cellText }) => `cell|${tableNumber}|${rowText}|${header}|${cellText}`;

// ownReadOf — the canonicalizer's OWN reader: { [tableNumber]: { caption, headingText, headerList, rowCellListList, noteByNumber } }
const ownReadOf = (sourceText) => {
	const readByNumber = {};
	let currentTable = null;
	let noteTable = null;
	let headingText = '';
	sourceText.split('\n').forEach((oneLine) => {
		const headingMatch = oneLine.match(HEADING_REGEX);
		if (headingMatch !== null) {
			headingText = headingMatch[1];
			noteTable = null;
			return;
		}
		const captionMatch = oneLine.match(CAPTION_REGEX);
		if (captionMatch !== null) {
			currentTable = { caption: captionMatch[2], headingText, headerList: null, rowCellListList: [], noteByNumber: {} };
			readByNumber[Number(captionMatch[1])] = currentTable;
			noteTable = null;
			return;
		}
		if (oneLine === '</table>') {
			noteTable = currentTable;
			currentTable = null;
			return;
		}
		const noteMatch = oneLine.match(NOTE_LINE_REGEX);
		if (noteTable !== null && noteMatch !== null) {
			noteTable.noteByNumber[noteMatch[1]] = noteMatch[2];
			return;
		}
		if (noteTable !== null && oneLine !== '' && oneLine !== '>') {
			noteTable = null;
		}
		if (currentTable === null || !oneLine.startsWith('<tr>')) {
			return;
		}
		const cellList = [...oneLine.matchAll(/<t[hd]>(.*?)<\/t[hd]>/g)].map((oneMatch) => oneMatch[1].replace(/<\/?code>/g, ''));
		if (currentTable.headerList === null) {
			currentTable.headerList = cellList;
			return;
		}
		currentTable.rowCellListList.push(cellList);
	});
	return readByNumber;
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ ruleModulePath }) => {
		// -----------------------------------------------------------------
		// canonicalizeSource — the snapshot → statements (never the graph)
		// -----------------------------------------------------------------
		const canonicalizeSource = ({ snapshotPath, verifiedFileList }, callback) => {
			const profileRead = sourceProfileFor({ snapshotDirPath: snapshotPath });
			if (profileRead.refusalText !== undefined) {
				callback(profileRead.refusalText);
				return;
			}
			const { sourceProfile } = profileRead;
			const sourceFilePath = path.join(snapshotPath, sourceProfile.sourceFileName);
			if (!fs.existsSync(sourceFilePath)) {
				callback(`${moduleName} REFUSED: '${sourceFilePath}' is absent`);
				return;
			}
			const readByNumber = ownReadOf(fs.readFileSync(sourceFilePath, 'utf8'));
			const tableNumberListOfKind = (tableKind) => sourceProfile.tableList.filter((oneTable) => oneTable.tableKind === tableKind).map((oneTable) => oneTable.tableNumber);
			const missingTableNumber = sourceProfile.tableList.map((oneTable) => oneTable.tableNumber).find((tableNumber) => readByNumber[tableNumber] === undefined);
			if (missingTableNumber !== undefined) {
				callback(`${moduleName} REFUSED: the source captions no Table ${missingTableNumber}`);
				return;
			}
			// the Clause 8 tables say which Clause 5 table they repeat: "(Table n)"
			const clause8ByClause5 = {};
			tableNumberListOfKind('clause8Term').forEach((clause8) => {
				const pairingMatch = readByNumber[clause8].caption.match(CLAUSE8_PAIRING_REGEX);
				if (pairingMatch !== null) {
					clause8ByClause5[pairingMatch[1]] = clause8;
				}
			});
			const notCarriedTableNumberList = tableNumberListOfKind('notCarried');
			const optionSetTableNumberList = sourceProfile.optionSetList.map((oneSet) => oneSet.clause5);
			const statements = new Map();
			let shapeFault = '';

			Object.keys(readByNumber).map(Number).forEach((tableNumber) => {
				const oneRead = readByNumber[tableNumber];
				const isNotCarried = notCarriedTableNumberList.indexOf(tableNumber) !== -1;
				const isOptionSetTable = optionSetTableNumberList.indexOf(tableNumber) !== -1;
				statements.set(`caption|${tableNumber}|${oneRead.caption}`, isOptionSetTable ? {} : omitted(OMITTED_KIND.TABLE_CAPTION, { [OMITTED_TEXT_PROPERTY_NAME]: oneRead.caption }));
				if (isOptionSetTable) {
					statements.set(`heading|${tableNumber}|${oneRead.headingText}`, {});
				}
				const referencedNoteNumberSet = new Set();
				oneRead.rowCellListList.forEach((cellList) => {
					const rowShapeErratum = sourceProfile.rowShapeErratumList.find((oneErratum) => oneErratum.tableNumber === tableNumber && oneErratum.rowFirstCell === cellList[0]);
					const presentHeaderList = rowShapeErratum === undefined ? oneRead.headerList : oneRead.headerList.filter((oneHeader) => rowShapeErratum.absentHeaderList.indexOf(oneHeader) === -1);
					if (presentHeaderList.length !== cellList.length) {
						shapeFault = shapeFault || `Table ${tableNumber} row '${cellList[0]}' has ${cellList.length} cells for ${presentHeaderList.length} headers`;
						return;
					}
					presentHeaderList.forEach((oneHeader, headerIndex) => {
						statements.set(cellStatementOf({ tableNumber, rowText: cellList[0], header: oneHeader, cellText: cellList[headerIndex] }), isNotCarried ? omitted(OMITTED_KIND.SUITABLE_NAMESPACE_TABLE, { [OMITTED_TEXT_PROPERTY_NAME]: cellList[headerIndex] }) : {});
						if (oneHeader === 'Definition') {
							const referenceMatch = cellList[headerIndex].match(NOTE_REFERENCE_REGEX);
							[...(referenceMatch === null ? [] : referenceMatch[1].matchAll(NOTE_NUMBER_REGEX))].forEach((noteMatch) => referencedNoteNumberSet.add(noteMatch[1]));
						}
					});
				});
				Object.keys(oneRead.noteByNumber).forEach((noteNumber) => {
					const noteText = oneRead.noteByNumber[noteNumber];
					statements.set(`note|${tableNumber}|${noteNumber}|${noteText}`, referencedNoteNumberSet.has(noteNumber) && !isNotCarried ? {} : omitted(OMITTED_KIND.UNREFERENCED_NOTE, { [OMITTED_TEXT_PROPERTY_NAME]: noteText }));
				});
			});
			if (shapeFault !== '') {
				callback(`${moduleName} REFUSED: ${shapeFault} (no declared erratum explains it; the forge refuses such a source too)`);
				return;
			}
			// the structure the tables state
			const nameColumnListOf = (tableNumber) => {
				const nameHeaderIndex = readByNumber[tableNumber].headerList.findIndex((oneHeader) => GRAPH_PROPERTY_NAME_BY_HEADER[oneHeader] === 'name');
				return readByNumber[tableNumber].rowCellListList.map((cellList) => cellList[nameHeaderIndex]);
			};
			const classTableNumber = sourceProfile.classTablePair.clause5;
			nameColumnListOf(classTableNumber).forEach((className) => statements.set(`structure|class|${className}`, {}));
			sourceProfile.propertyTablePairList.forEach(({ owningClass, clause5 }) => nameColumnListOf(clause5).forEach((propertyAlias) => statements.set(`structure|property|${owningClass}|${propertyAlias}`, {})));
			sourceProfile.optionSetList.forEach(({ owningClass, propertyAlias, clause5 }) => {
				statements.set(`structure|optionSet|${owningClass}|${propertyAlias}`, {});
				nameColumnListOf(clause5).forEach((valueAlias) => statements.set(`structure|optionValue|${owningClass}|${propertyAlias}|${valueAlias}`, {}));
			});
			readByNumber[sourceProfile.namespaceTableNumber].rowCellListList.forEach((cellList) => statements.set(`structure|namespace|${cellList[0]}`, {}));
			Object.values(clause8ByClause5).forEach((clause8) => {
				const namespaceHeaderIndex = readByNumber[clause8].headerList.indexOf('Namespace');
				readByNumber[clause8].rowCellListList.filter((cellList) => cellList[namespaceHeaderIndex] !== NO_IRI_CELL_TEXT)
					.forEach((cellList) => statements.set(`structure|termNamespace|${clause8}|${cellList[0]}|${cellList[namespaceHeaderIndex]}`, {}));
			});
			callback('', { statements, stats: { statementCount: statements.size } });
		};

		// -----------------------------------------------------------------
		// emitFromGraph — the materialized graph → statements (never a source file)
		// -----------------------------------------------------------------
		const emitFromGraph = ({ reader }, callback) => {
			reader.readAll((readError, graph) => {
				if (readError) {
					callback(readError);
					return;
				}
				const statements = new Map();
				const nodeById = graph.nodes.reduce((byId, oneNode) => ({ ...byId, [oneNode.stableId]: oneNode }), {});
				let fault;
				const tableNumberListOf = (oneNode) => {
					const tablesMatch = String(oneNode.properties.sourceTables).match(SOURCE_TABLES_REGEX);
					if (tablesMatch === null) {
						fault = `node '${oneNode.stableId}' carries sourceTables ${JSON.stringify(oneNode.properties.sourceTables)}, not 'Table <n>[, Table <n>]'`;
						return [];
					}
					return [Number(tablesMatch[1])].concat(tablesMatch[2] === undefined ? [] : [Number(tablesMatch[2])]);
				};
				// cellStatementsOf — a node's restatement of its row in one table: every header of that table whose graph property is
				// present (a term node with no termIri restates the IRI and Namespace cells as the no-IRI text, as the id rows say)
				const cellStatementsOf = ({ oneNode, tableNumber, headerList, propertyNameByHeader }) => {
					const { properties } = oneNode;
					const rowText = properties[propertyNameByHeader[headerList[0]]];
					headerList.forEach((oneHeader) => {
						const graphPropertyName = propertyNameByHeader[oneHeader];
						const cellText = properties[graphPropertyName] === undefined && NO_TERM_HEADER_LIST.indexOf(oneHeader) !== -1 && properties.termDescription !== undefined
							? NO_IRI_CELL_TEXT
							: properties[graphPropertyName];
						if (cellText !== undefined) {
							statements.set(cellStatementOf({ tableNumber, rowText, header: oneHeader, cellText }), {});
						}
					});
				};
				// the header list of each table comes from the profile of the snapshot the graph says it was forged from (its root's
				// snapshotKey): the table SHAPES are profile data the emitter shares with the loader (README_ValidationCertificate.md)
				const rootNode = graph.nodes.find((oneNode) => oneNode.role === ROOT_ROLE);
				const profileRead = sourceProfileForKey({ snapshotKey: rootNode === undefined ? undefined : rootNode.properties.snapshotKey });
				if (profileRead.refusalText !== undefined) {
					callback('', { fault: profileRead.refusalText });
					return;
				}
				const headerListByTable = profileRead.sourceProfile.tableList.reduce((byTable, oneTable) => ({ ...byTable, [oneTable.tableNumber]: oneTable.headerList }), {});
				const referencedNoteStatementsOf = ({ oneNode, tableNumber }) => {
					if (oneNode.properties.referencedNotes === undefined) {
						return;
					}
					String(oneNode.properties.referencedNotes).split('\n').forEach((noteLine) => {
						const noteMatch = noteLine.match(GRAPH_NOTE_LINE_REGEX);
						if (noteMatch === null) {
							fault = `node '${oneNode.stableId}' carries a referencedNotes line that is not 'NOTE n—text': ${JSON.stringify(noteLine.slice(0, 60))}`;
							return;
						}
						statements.set(`note|${tableNumber}|${noteMatch[1]}|${noteMatch[2]}`, {});
					});
				};

				graph.nodes.forEach((oneNode) => {
					const { stableId, role, properties } = oneNode;
					if (role === ROOT_ROLE || NOT_SOURCE_ROLE_LIST.indexOf(role) !== -1) {
						return;
					}
					const tableNumberList = tableNumberListOf(oneNode);
					if (tableNumberList.length === 0) {
						return;
					}
					const headerListOf = (tableNumber) => {
						if (headerListByTable[tableNumber] === undefined) {
							fault = `node '${stableId}' names Table ${tableNumber}, which snapshot ${rootNode.properties.snapshotKey}'s profile does not list`;
							return [];
						}
						return headerListByTable[tableNumber];
					};
					if (role === 'DmeSupport') {
						cellStatementsOf({ oneNode, tableNumber: tableNumberList[0], headerList: headerListOf(tableNumberList[0]), propertyNameByHeader: NAMESPACE_TABLE_GRAPH_PROPERTY_NAME_BY_HEADER });
						return;
					}
					if (role === 'DmeOptionSet') {
						statements.set(`caption|${tableNumberList[0]}|${properties.name}`, {});
						statements.set(`heading|${tableNumberList[0]}|${properties.sectionHeading}`, {});
						return;
					}
					if (['DmeClass', 'DmeProperty', 'DmeOptionValue'].indexOf(role) === -1 || tableNumberList.length !== 2) {
						fault = `node '${stableId}' has role ${role} and sourceTables ${properties.sourceTables}, which no source table pair maps to`;
						return;
					}
					tableNumberList.forEach((tableNumber) => cellStatementsOf({ oneNode, tableNumber, headerList: headerListOf(tableNumber), propertyNameByHeader: GRAPH_PROPERTY_NAME_BY_HEADER }));
					referencedNoteStatementsOf({ oneNode, tableNumber: tableNumberList[0] });
				});

				// the structural edges, each read as the statement the source tables make of it (a registry keyed by edge type and end roles)
				const ownerOf = (childNode, edgeType) => {
					const owningEdge = graph.edges.find((candidateEdge) => candidateEdge.type === edgeType && candidateEdge.toStableId === childNode.stableId);
					return owningEdge === undefined ? undefined : nodeById[owningEdge.fromStableId];
				};
				const termNamespaceReading = ({ fromNode, toNode, locator }) => {
					const tableNumberList = tableNumberListOf(fromNode);
					return locator !== TERM_NAMESPACE_LOCATOR || tableNumberList.length !== 2
						? { fault: `REFERENCES ${fromNode.stableId} -> ${toNode.stableId} has locator ${locator}, not ${TERM_NAMESPACE_LOCATOR}, or its node names no Clause 8 table` }
						: { statementText: `structure|termNamespace|${tableNumberList[1]}|${fromNode.properties.name}|${toNode.properties.name}` };
				};
				const edgeReadingByKey = {
					[`HAS_CLASS|${ROOT_ROLE}|DmeClass`]: ({ toNode }) => ({ statementText: `structure|class|${toNode.properties.name}` }),
					[`HAS_SUPPORT|${ROOT_ROLE}|DmeSupport`]: ({ toNode }) => ({ statementText: `structure|namespace|${toNode.properties.name}` }),
					'HAS_PROPERTY|DmeClass|DmeProperty': ({ fromNode, toNode }) => ({ statementText: `structure|property|${fromNode.properties.name}|${toNode.properties.name}` }),
					'HAS_OPTION_SET|DmeProperty|DmeOptionSet': ({ fromNode }) => {
						const classNode = ownerOf(fromNode, 'HAS_PROPERTY');
						return classNode === undefined
							? { fault: `property '${fromNode.stableId}' owns an option set but has no HAS_PROPERTY owner` }
							: { statementText: `structure|optionSet|${classNode.properties.name}|${fromNode.properties.name}` };
					},
					'HAS_VALUE|DmeOptionSet|DmeOptionValue': ({ fromNode, toNode }) => {
						const propertyNode = ownerOf(fromNode, 'HAS_OPTION_SET');
						const classNode = propertyNode === undefined ? undefined : ownerOf(propertyNode, 'HAS_PROPERTY');
						return classNode === undefined
							? { fault: `option set '${fromNode.stableId}' has no property and class owner` }
							: { statementText: `structure|optionValue|${classNode.properties.name}|${propertyNode.properties.name}|${toNode.properties.name}` };
					},
					'REFERENCES|DmeClass|DmeSupport': termNamespaceReading,
					'REFERENCES|DmeProperty|DmeSupport': termNamespaceReading,
					'REFERENCES|DmeOptionValue|DmeSupport': termNamespaceReading,
				};
				graph.edges.forEach((oneEdge) => {
					const fromNode = nodeById[oneEdge.fromStableId];
					const toNode = nodeById[oneEdge.toStableId];
					if (fromNode === undefined || toNode === undefined) {
						fault = `edge ${oneEdge.type} ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has an endpoint the read did not return`;
						return;
					}
					if (NOT_SOURCE_ROLE_LIST.indexOf(fromNode.role) !== -1 || NOT_SOURCE_ROLE_LIST.indexOf(toNode.role) !== -1) {
						return;
					}
					const edgeReading = edgeReadingByKey[`${oneEdge.type}|${fromNode.role}|${toNode.role}`];
					if (edgeReading === undefined) {
						fault = `edge ${oneEdge.type} (${fromNode.role} -> ${toNode.role}) ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has no reading`;
						return;
					}
					const readingResult = edgeReading({ fromNode, toNode, locator: oneEdge.properties === undefined ? undefined : oneEdge.properties.locator });
					if (readingResult.fault !== undefined) {
						fault = readingResult.fault;
						return;
					}
					statements.set(readingResult.statementText, {});
				});
				if (fault !== undefined) {
					callback('', { fault });
					return;
				}
				callback('', { statements, stats: { nodeCount: graph.nodes.length, edgeCount: graph.edges.length, statementCount: statements.size } });
			});
		};

		const omissionDeclaration = Object.freeze({
			rule: ruleModulePath,
			kindPropertyName: OMITTED_KIND_PROPERTY_NAME,
			kindList: Object.freeze(Object.values(OMITTED_KIND)),
			textBearingKindList: Object.freeze(Object.values(OMITTED_KIND)),
			textPropertyName: OMITTED_TEXT_PROPERTY_NAME,
			caveatText:
				'suitableNamespaceTable is a cell of Table 10, the namespace schemas "used by or suitable for use with" SCD application profiles ' +
				'(Clause 6), not the identifiers of SCD\'s own terms (those are Table 11, carried); unreferencedNote is a NOTE no definition of its ' +
				'table refers to (for example the NOTE 1 and NOTE 2 repeated under every property table, and the NOTEs of Tables 10 and 11): the ' +
				'NOTEs a definition refers to ("See NOTE n") are carried on its node as referencedNotes; tableCaption is the caption of a table ' +
				'other than 5 and 7 (those two are the Option Set names), checked word for word by the loader against the profile.',
		});

		const semanticValidationLimit =
			'SEMANTIC round trip of the SCD snapshot (1484.20.3-2022.md) over the TABLES and the NOTEs they refer to, not the whole document: ' +
			'every present cell of the Clause 5 tables 1 to 9, the namespace table 11 and the Clause 8 tables 12 to 20, keyed by table, row (Ref, ' +
			'alias or prefix) and header, the no-IRI text of the six id rows included; every NOTE a definition refers to; the captions of Tables ' +
			'5 and 7 and the heading they sit under; the structure the tables state (classes, each class\'s properties, the option sets and their ' +
			'values, the namespaces and which namespace each term names), read back from HAS_CLASS, HAS_PROPERTY, HAS_OPTION_SET, HAS_VALUE, ' +
			'HAS_SUPPORT and REFERENCES termNamespace. A cell an erratum declares absent (D1, D2) is absent on both sides. EXPLICITLY OMITTED and ' +
			'listed: see the omission caveat. NOT modelled: the prose of Clauses 1 to 4, 6, 7 and the running text of 5 and 8, row ORDER, and the ' +
			'values the walk derives (sourceTables, sourceErratum, path, depth, searchText) and the root\'s provenance fields (checked by the framework).';

		return { canonicalizeSource, emitFromGraph, semanticValidationLimit, omissionDeclaration };
	};

module.exports = moduleFunction({ moduleName });
