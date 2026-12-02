'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdRoundTripPair.js — H4 for the SCD forge bundle (odite P1, as amended by AMENDMENTS 1 and 2). A SOURCE-side canonicalizer and a
// GRAPH-side emitter held apart on purpose. The canonicalizer reads only the snapshot's Markdown, with its OWN reader of captions,
// rows, NOTE lines and headings (it shares no code with scdTableLoader.js or scdWalk.js), and derives the Clause 5 / Clause 8 pairing
// from the Clause 8 captions ("(Table n)"). The emitter reads only the materialized graph. What both still take from the snapshot's
// profile is listed in README_ValidationCertificate.md.
//
// NODES, NOT ONLY STATEMENTS (AMENDMENT 2 item 1; critique pass 2 F1, the deep review's F-10). Every node of a source role is
// ACCOUNTED FOR exactly once by its ROW KEY (T<table>|<first cell of its Clause 5 or namespace row>, or T<table>|vocab for an option
// set):
//   - each node owns exactly one owning edge of its role (HAS_CLASS, HAS_PROPERTY, HAS_OPTION_SET, HAS_VALUE, HAS_SUPPORT); an orphan
//     is a FAULT;
//   - two nodes claiming one row key (a copy under another stableId) is a FAULT;
//   - a node whose stableId is not the identity rule's form for its owners and name is a FAULT;
//   - two edges with the same type, ends and locator are a FAULT.
// Every row of the source is a node| statement, so a node missing from the graph is LOST.
// EVERY PROPERTY IS ACCOUNTED FOR (AMENDMENT 2 item 2): a node property is read into a statement, checked here against its rule
// (labels, parentId, path, crossRefs), or a declared framework field. Any other property is a FAULT, so a returning termCurie, an
// authored clauseRef on an option value or a filled crossRefs cannot pass at invented 0.
//
// Statements (every value is part of its key, so the harness's key-only diff is also a value diff):
//   node|<row key>                                    a source row, as a node (graph: a node accounted for by that row key)
//   cell|<table>|<row>|<header>|<cell text>           every present cell of Tables 1 to 9, 11 and 12 to 20
//   caption|<table>|<caption>, heading|<table>|<text> Tables 5 and 7 (the option sets' names and sectionHeading)
//   note|<row key>|<n>|<text>                         a NOTE carried on THAT node: cited by its definition ("See NOTE n"), or a Table
//                                                     11 NOTE the profile attaches to that namespace
//   erratum|<row key>|<id>                            an erratum the profile declares for that row (graph: the node's sourceErratum)
//   structure|…                                       classes, properties, option sets and values, namespaces, each term's namespace
// Explicitly omitted, each naming its kind: Table 10 and its NOTEs; a NOTE carried by no node; every caption but 5 and 7. A cell an
// erratum declares absent (D1, D2) is not a statement on either side.

const fs = require('fs');
const path = require('path');
const { sourceProfileFor, sourceProfileForKey } = require('./scdSourceProfiles');
const scdForgeDeclaration = require('./scdForgeDeclaration');
const { universalMintPropertyNameListFor } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'contractGraphKit'));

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
const OPTION_SET_ROW_TEXT = 'vocab';
const NO_CROSS_REFS_TEXT = '[]';

const OMITTED_KIND = Object.freeze({
	SUITABLE_NAMESPACE_TABLE: 'suitableNamespaceTable',
	UNREFERENCED_NOTE: 'unreferencedNote',
	TABLE_CAPTION: 'tableCaption',
});
const OMITTED_KIND_PROPERTY_NAME = 'omittedKind';
const OMITTED_TEXT_PROPERTY_NAME = 'text';
const omitted = (kind, extra) => ({ explicitlyOmitted: true, [OMITTED_KIND_PROPERTY_NAME]: kind, ...(extra || {}) });

// the graph property that restates each header's cell (Table 11's Namespace cell is the namespace node's name)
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

// ACCOUNTED PROPERTIES, by role. Framework fields: the names the kit mints on every node (contractGraphKit.js), the graph identity,
// the finalizer's depth, and a vectorized graph's vector fields. The rest are read here: into statements, or checked by rule.
const VECTOR_FIELD_PROPERTY_NAME_LIST = Object.freeze(['embedding', 'embeddingModelVersion', 'embeddingRef']);
const FRAMEWORK_FIELD_NAME_LIST = Object.freeze(universalMintPropertyNameListFor({ stableUriPropertyName: scdForgeDeclaration.stableUriPropertyName })
	.concat(['stableId', 'depth', 'crossRefs'], VECTOR_FIELD_PROPERTY_NAME_LIST));
const TERM_READ_PROPERTY_NAME_LIST = Object.freeze(['description', 'termIri', 'termNamespace', 'termDescription', 'scdAnnotation', 'referencedNotes', 'sourceTables', 'sourceErratum']);
const READ_PROPERTY_NAME_LIST_BY_ROLE = Object.freeze({
	DmeClass: Object.freeze(['clauseRef'].concat(TERM_READ_PROPERTY_NAME_LIST)),
	DmeProperty: Object.freeze(['clauseRef', 'rangeIncludes', 'ordinality', 'cardinality'].concat(TERM_READ_PROPERTY_NAME_LIST)),
	DmeOptionSet: Object.freeze(['sectionHeading', 'sourceTables']),
	// no clauseRef: an option value's table has no Ref column (AMENDMENT 1 item 2); Domain and Range Includes are Table 7's headers
	DmeOptionValue: Object.freeze(['domain', 'rangeIncludes'].concat(TERM_READ_PROPERTY_NAME_LIST)),
	DmeSupport: Object.freeze(['namespaceIri', 'namespaceStandard', 'referencedNotes', 'sourceTables']),
});
const accountedPropertyNameSetByRole = Object.freeze(Object.keys(READ_PROPERTY_NAME_LIST_BY_ROLE).reduce((byRole, oneRole) => ({ ...byRole, [oneRole]: new Set(READ_PROPERTY_NAME_LIST_BY_ROLE[oneRole].concat(FRAMEWORK_FIELD_NAME_LIST)) }), {}));
// each source role's one owning edge type, and its per-standard label (restated, not imported, so the emitter shares nothing of the walk)
const OWNING_EDGE_TYPE_BY_ROLE = Object.freeze({ DmeClass: 'HAS_CLASS', DmeProperty: 'HAS_PROPERTY', DmeOptionSet: 'HAS_OPTION_SET', DmeOptionValue: 'HAS_VALUE', DmeSupport: 'HAS_SUPPORT' });
const PER_STANDARD_LABEL_BY_ROLE = Object.freeze({ DmeClass: 'ScdClass', DmeProperty: 'ScdProperty', DmeOptionSet: 'ScdOptionSet', DmeOptionValue: 'ScdOptionValue', DmeSupport: 'ScdNamespace' });
const FORGED_NODE_LABEL = 'ForgedNode';
// the labels replay stamps on a block's nodes when it materializes them (lib/vocabulary/graph-contract.js producer-local list)
const REPLAY_BLOCK_LABEL_LIST = Object.freeze(['StandardBase', 'StandardLayer']);
// ⟪odite DR gate 6, 2026-12-01⟫ a bridge's pair-scoped scaffold label (BridgedRelation_<A>_<B>, stripped at finish) lands on a node a citation
// names, and the round-trip stage runs before finish: a label in exactly that declared grammar is ignored like the replay labels; any other faults
const BRIDGE_PAIR_LABEL_RE = new RegExp(require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'graph-contract')).BRIDGE_PAIR_LABEL_PATTERN_SOURCE);
// AMENDMENT 3: what every edge may carry, by type (the kit stamps provenanceTier 'structural' on every forge edge; the walk adds a
// locator only to a term's REFERENCES to its namespace). Any other edge property, or another value, is an emission fault.
const STRUCTURAL_PROVENANCE_TIER = 'structural';
const EDGE_PROPERTY_EXPECTATION_BY_TYPE = Object.freeze({
	HAS_CLASS: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
	HAS_PROPERTY: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
	HAS_OPTION_SET: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
	HAS_VALUE: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
	HAS_SUPPORT: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
	REFERENCES: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER, locator: TERM_NAMESPACE_LOCATOR }),
});

const rowKeyOf = ({ tableNumber, rowText }) => `T${tableNumber}|${rowText}`;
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
			const clause5ByClause8 = {};
			tableNumberListOfKind('clause8Term').forEach((clause8) => {
				const pairingMatch = readByNumber[clause8].caption.match(CLAUSE8_PAIRING_REGEX);
				if (pairingMatch !== null) {
					clause5ByClause8[clause8] = Number(pairingMatch[1]);
				}
			});
			const notCarriedTableNumberList = tableNumberListOfKind('notCarried');
			const optionSetTableNumberList = sourceProfile.optionSetList.map((oneSet) => oneSet.clause5);
			const nodeTableNumberList = [sourceProfile.classTablePair.clause5].concat(sourceProfile.propertyTablePairList.map((onePair) => onePair.clause5), optionSetTableNumberList, [sourceProfile.namespaceTableNumber]);
			const statements = new Map();
			let shapeFault = '';
			const presentCellsOf = ({ tableNumber, cellList }) => {
				const oneRead = readByNumber[tableNumber];
				const rowShapeErratum = sourceProfile.rowShapeErratumList.find((oneErratum) => oneErratum.tableNumber === tableNumber && oneErratum.rowFirstCell === cellList[0]);
				const presentHeaderList = rowShapeErratum === undefined ? oneRead.headerList : oneRead.headerList.filter((oneHeader) => rowShapeErratum.absentHeaderList.indexOf(oneHeader) === -1);
				if (presentHeaderList.length !== cellList.length) {
					shapeFault = shapeFault || `Table ${tableNumber} row '${cellList[0]}' has ${cellList.length} cells for ${presentHeaderList.length} headers`;
					return [];
				}
				return presentHeaderList.map((oneHeader, headerIndex) => ({ header: oneHeader, cellText: cellList[headerIndex] }));
			};
			// which NOTEs each node carries: cited by its own definition, or attached to a namespace by the profile
			const carriedNoteNumberSetByTable = {};
			const carryNote = ({ tableNumber, rowText, noteNumber }) => {
				carriedNoteNumberSetByTable[tableNumber] = carriedNoteNumberSetByTable[tableNumber] || new Set();
				carriedNoteNumberSetByTable[tableNumber].add(noteNumber);
				const noteText = readByNumber[tableNumber].noteByNumber[noteNumber];
				statements.set(`note|${rowKeyOf({ tableNumber, rowText })}|${noteNumber}|${noteText}`, {});
			};

			Object.keys(readByNumber).map(Number).forEach((tableNumber) => {
				const oneRead = readByNumber[tableNumber];
				const isNotCarried = notCarriedTableNumberList.indexOf(tableNumber) !== -1;
				const isOptionSetTable = optionSetTableNumberList.indexOf(tableNumber) !== -1;
				statements.set(`caption|${tableNumber}|${oneRead.caption}`, isOptionSetTable ? {} : omitted(OMITTED_KIND.TABLE_CAPTION, { [OMITTED_TEXT_PROPERTY_NAME]: oneRead.caption }));
				if (isOptionSetTable) {
					statements.set(`heading|${tableNumber}|${oneRead.headingText}`, {});
					statements.set(`node|${rowKeyOf({ tableNumber, rowText: OPTION_SET_ROW_TEXT })}`, {});
				}
				oneRead.rowCellListList.forEach((cellList) => {
					const presentCellList = presentCellsOf({ tableNumber, cellList });
					presentCellList.forEach(({ header, cellText }) => statements.set(cellStatementOf({ tableNumber, rowText: cellList[0], header, cellText }), isNotCarried ? omitted(OMITTED_KIND.SUITABLE_NAMESPACE_TABLE, { [OMITTED_TEXT_PROPERTY_NAME]: cellText }) : {}));
					if (nodeTableNumberList.indexOf(tableNumber) !== -1) {
						statements.set(`node|${rowKeyOf({ tableNumber, rowText: cellList[0] })}`, {});
					}
					const definitionCell = presentCellList.find(({ header }) => header === 'Definition');
					const referenceMatch = definitionCell === undefined ? null : definitionCell.cellText.match(NOTE_REFERENCE_REGEX);
					[...(referenceMatch === null ? [] : referenceMatch[1].matchAll(NOTE_NUMBER_REGEX))].forEach((noteMatch) => carryNote({ tableNumber, rowText: cellList[0], noteNumber: noteMatch[1] }));
				});
			});
			if (shapeFault !== '') {
				callback(`${moduleName} REFUSED: ${shapeFault} (no declared erratum explains it; the forge refuses such a source too)`);
				return;
			}
			sourceProfile.namespaceNoteAttachmentList.forEach((oneAttachment) => oneAttachment.prefixList.forEach((namespacePrefix) => carryNote({ tableNumber: sourceProfile.namespaceTableNumber, rowText: namespacePrefix, noteNumber: oneAttachment.noteNumber })));
			// every NOTE no node carries is a declared omission
			Object.keys(readByNumber).map(Number).forEach((tableNumber) => Object.keys(readByNumber[tableNumber].noteByNumber).forEach((noteNumber) => {
				const isCarried = carriedNoteNumberSetByTable[tableNumber] !== undefined && carriedNoteNumberSetByTable[tableNumber].has(noteNumber);
				if (!isCarried) {
					const noteText = readByNumber[tableNumber].noteByNumber[noteNumber];
					statements.set(`note|T${tableNumber}|${noteNumber}|${noteText}`, omitted(OMITTED_KIND.UNREFERENCED_NOTE, { [OMITTED_TEXT_PROPERTY_NAME]: noteText }));
				}
			}));
			// the errata the profile declares, each on the row key of the node it stamps (a Clause 8 row's erratum stamps its Clause 5 row)
			const clause5RowTextOf = ({ tableNumber, rowFirstCell }) => {
				if (clause5ByClause8[tableNumber] === undefined) {
					return { tableNumber, rowText: rowFirstCell };
				}
				const clause5 = clause5ByClause8[tableNumber];
				const aliasIndex = readByNumber[tableNumber].rowCellListList.findIndex((cellList) => cellList[0] === rowFirstCell);
				return { tableNumber: clause5, rowText: aliasIndex === -1 ? `(no row ${rowFirstCell})` : readByNumber[clause5].rowCellListList[aliasIndex][0] };
			};
			sourceProfile.rowShapeErratumList.concat(sourceProfile.cellTextErratumList)
				.map((oneErratum) => ({ erratumId: oneErratum.erratumId, ...clause5RowTextOf({ tableNumber: oneErratum.tableNumber, rowFirstCell: oneErratum.rowFirstCell }) }))
				.concat(sourceProfile.definitionMismatchErratumList.map((oneErratum) => ({ erratumId: oneErratum.erratumId, ...clause5RowTextOf({ tableNumber: oneErratum.tableNumber, rowFirstCell: oneErratum.alias }) })))
				.forEach(({ erratumId, tableNumber, rowText }) => statements.set(`erratum|${rowKeyOf({ tableNumber, rowText })}|${erratumId}`, {}));
			// the structure the tables state
			const nameColumnListOf = (tableNumber) => {
				const nameHeaderIndex = readByNumber[tableNumber].headerList.findIndex((oneHeader) => GRAPH_PROPERTY_NAME_BY_HEADER[oneHeader] === 'name');
				return readByNumber[tableNumber].rowCellListList.map((cellList) => cellList[nameHeaderIndex]);
			};
			nameColumnListOf(sourceProfile.classTablePair.clause5).forEach((className) => statements.set(`structure|class|${className}`, {}));
			sourceProfile.propertyTablePairList.forEach(({ owningClass, clause5 }) => nameColumnListOf(clause5).forEach((propertyAlias) => statements.set(`structure|property|${owningClass}|${propertyAlias}`, {})));
			sourceProfile.optionSetList.forEach(({ owningClass, propertyAlias, clause5 }) => {
				statements.set(`structure|optionSet|${owningClass}|${propertyAlias}`, {});
				nameColumnListOf(clause5).forEach((valueAlias) => statements.set(`structure|optionValue|${owningClass}|${propertyAlias}|${valueAlias}`, {}));
			});
			readByNumber[sourceProfile.namespaceTableNumber].rowCellListList.forEach((cellList) => statements.set(`structure|namespace|${cellList[0]}`, {}));
			Object.keys(clause5ByClause8).map(Number).forEach((clause8) => {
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
				const faultList = [];
				const statements = new Map();
				const nodeById = graph.nodes.reduce((byId, oneNode) => ({ ...byId, [oneNode.stableId]: oneNode }), {});
				const rootNodeList = graph.nodes.filter((oneNode) => oneNode.role === ROOT_ROLE);
				if (rootNodeList.length !== 1) {
					callback('', { fault: `the graph holds ${rootNodeList.length} ${ROOT_ROLE} nodes (${rootNodeList.map((oneNode) => oneNode.stableId).join(', ')}): one standard has exactly one root (AMENDMENT 3, R1)` });
					return;
				}
				const rootNode = rootNodeList[0];
				const profileRead = sourceProfileForKey({ snapshotKey: rootNode === undefined ? undefined : rootNode.properties.snapshotKey });
				if (profileRead.refusalText !== undefined) {
					callback('', { fault: profileRead.refusalText });
					return;
				}
				// the header list of each table comes from the profile of the snapshot the graph says it was forged from (the table SHAPES)
				const headerListByTable = profileRead.sourceProfile.tableList.reduce((byTable, oneTable) => ({ ...byTable, [oneTable.tableNumber]: oneTable.headerList }), {});

				// EDGES FIRST: every edge once (type, ends, locator); each source-role node's owning edges
				const edgeCountByKey = new Map();
				const owningEdgeListByChild = new Map();
				graph.edges.forEach((oneEdge) => {
					const locator = oneEdge.properties === undefined ? undefined : oneEdge.properties.locator;
					const edgeKey = `${oneEdge.type}|${oneEdge.fromStableId}|${oneEdge.toStableId}|${locator}`;
					edgeCountByKey.set(edgeKey, (edgeCountByKey.get(edgeKey) || 0) + 1);
					const childNode = nodeById[oneEdge.toStableId];
					if (childNode !== undefined && OWNING_EDGE_TYPE_BY_ROLE[childNode.role] === oneEdge.type) {
						owningEdgeListByChild.set(childNode.stableId, (owningEdgeListByChild.get(childNode.stableId) || []).concat([oneEdge]));
					}
				});
				const duplicatedEdgeKey = [...edgeCountByKey.keys()].find((edgeKey) => edgeCountByKey.get(edgeKey) > 1);
				if (duplicatedEdgeKey !== undefined) {
					faultList.push(`edge ${duplicatedEdgeKey} appears ${edgeCountByKey.get(duplicatedEdgeKey)} times: every edge is in the graph once`);
				}
				const ownerOf = (childNode) => {
					const owningEdgeList = owningEdgeListByChild.get(childNode.stableId) || [];
					return owningEdgeList.length === 1 ? nodeById[owningEdgeList[0].fromStableId] : undefined;
				};
				const tableNumberListOf = (oneNode) => {
					const tablesMatch = String(oneNode.properties.sourceTables).match(SOURCE_TABLES_REGEX);
					return tablesMatch === null ? [] : [Number(tablesMatch[1])].concat(tablesMatch[2] === undefined ? [] : [Number(tablesMatch[2])]);
				};
				// expectedStableIdOf — the identity rule restated from the graph's own owners and names (never imported from the walk)
				const expectedStableIdOf = (oneNode) => {
					const ownerNode = ownerOf(oneNode);
					const ownerStableId = ownerNode === undefined ? '(no owner)' : ownerNode.stableId;
					const expectationByRole = {
						DmeClass: () => `scd:${oneNode.properties.name}`,
						DmeProperty: () => `${ownerStableId}/${oneNode.properties.name}`,
						DmeOptionSet: () => `${ownerStableId}/${OPTION_SET_ROW_TEXT}`,
						DmeOptionValue: () => `${ownerStableId}/${oneNode.properties.name}`,
						DmeSupport: () => `scd:namespace:${oneNode.properties.name}`,
					};
					return expectationByRole[oneNode.role]();
				};
				// expectedPathOf — the path rule restated: dotted owner names, 'vocab' for a set, 'namespace' before a prefix
				const expectedPathOf = (oneNode) => {
					const ownerNode = ownerOf(oneNode);
					const ownerPath = ownerNode === undefined || ownerNode.role === ROOT_ROLE ? undefined : ownerNode.properties.path;
					const expectationByRole = {
						DmeClass: () => oneNode.properties.name,
						DmeProperty: () => `${ownerPath}.${oneNode.properties.name}`,
						DmeOptionSet: () => `${ownerPath}.${OPTION_SET_ROW_TEXT}`,
						DmeOptionValue: () => `${ownerPath}.${oneNode.properties.name}`,
						DmeSupport: () => `namespace.${oneNode.properties.name}`,
					};
					return expectationByRole[oneNode.role]();
				};
				// cellStatementsOf — a node's restatement of its row in one table (a term node with no termIri restates IRI and Namespace as
				// the no-IRI text, as the id rows say)
				const cellStatementsOf = ({ oneNode, tableNumber, propertyNameByHeader }) => {
					const headerList = headerListByTable[tableNumber];
					if (headerList === undefined) {
						faultList.push(`node '${oneNode.stableId}' names Table ${tableNumber}, which snapshot ${rootNode.properties.snapshotKey}'s profile does not list`);
						return;
					}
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

				// AMENDMENT 3, R2: every node of the standard carries the declaration's _source (the root included)
				graph.nodes.filter((oneNode) => NOT_SOURCE_ROLE_LIST.indexOf(oneNode.role) === -1 && oneNode.properties._source !== scdForgeDeclaration.standardSource)
					.forEach((oneNode) => faultList.push(`node '${oneNode.stableId}' carries _source ${JSON.stringify(oneNode.properties._source)}, not '${scdForgeDeclaration.standardSource}'`));
				// NODES: each source-role node accounted for once, by its row key
				const stableIdByRowKey = new Map();
				graph.nodes.forEach((oneNode) => {
					const { stableId, role, properties } = oneNode;
					if (role === ROOT_ROLE || NOT_SOURCE_ROLE_LIST.indexOf(role) !== -1) {
						return;
					}
					if (accountedPropertyNameSetByRole[role] === undefined) {
						faultList.push(`node '${stableId}' has role ${role}, which no source table maps to`);
						return;
					}
					const unreadPropertyName = Object.keys(properties).find((propertyName) => !accountedPropertyNameSetByRole[role].has(propertyName));
					if (unreadPropertyName !== undefined) {
						faultList.push(`node '${stableId}' (${role}) carries a property the round trip does not account for: '${unreadPropertyName}'; every property is a compared statement, a ruled check or a framework field`);
					}
					if (properties.crossRefs !== undefined && properties.crossRefs !== NO_CROSS_REFS_TEXT) {
						faultList.push(`node '${stableId}' carries crossRefs ${String(properties.crossRefs).slice(0, 80)}: the SCD forge declares no cross-reference (FBB-001; the bridge relates SCD to other standards)`);
					}
					// labels are a SET (a materialized graph returns them in its own order), and replay stamps the block-membership label
					// (StandardBase on a base block's nodes; graph-contract.js names it producer-local); any other label is a fault
					const expectedLabelList = [FORGED_NODE_LABEL, PER_STANDARD_LABEL_BY_ROLE[role], role];
					const actualLabelList = oneNode.labels.filter((oneLabel) => REPLAY_BLOCK_LABEL_LIST.indexOf(oneLabel) === -1 && !BRIDGE_PAIR_LABEL_RE.test(oneLabel)).slice().sort();
					if (JSON.stringify(actualLabelList) !== JSON.stringify(expectedLabelList.slice().sort())) {
						faultList.push(`node '${stableId}' has labels ${JSON.stringify(oneNode.labels)}, not ${JSON.stringify(expectedLabelList)} (plus a replay block label)`);
					}
					const owningEdgeList = owningEdgeListByChild.get(stableId) || [];
					if (owningEdgeList.length !== 1) {
						faultList.push(`node '${stableId}' (${role}) has ${owningEdgeList.length} ${OWNING_EDGE_TYPE_BY_ROLE[role]} owner(s), where it must have exactly one (an orphan or a doubly-owned node is never a source row)`);
						return;
					}
					const ownerStableId = owningEdgeList.length === 1 ? owningEdgeList[0].fromStableId : '(no single owner)';
					if (properties.parentId !== ownerStableId) {
						faultList.push(`node '${stableId}' has parentId '${properties.parentId}', but its ${OWNING_EDGE_TYPE_BY_ROLE[role]} owner is '${ownerStableId}'`);
					}
					if (stableId !== expectedStableIdOf(oneNode)) {
						faultList.push(`node '${stableId}' is not the identity rule's '${expectedStableIdOf(oneNode)}' for its owner and name`);
					}
					if (properties.path !== expectedPathOf(oneNode)) {
						faultList.push(`node '${stableId}' has path '${properties.path}', not '${expectedPathOf(oneNode)}'`);
					}
					const tableNumberList = tableNumberListOf(oneNode);
					const expectedTableCount = role === 'DmeSupport' ? 1 : 2;
					if (tableNumberList.length !== expectedTableCount) {
						faultList.push(`node '${stableId}' carries sourceTables ${JSON.stringify(properties.sourceTables)}, not ${expectedTableCount} table(s)`);
						return;
					}
					const rowText = role === 'DmeOptionSet' ? OPTION_SET_ROW_TEXT : (role === 'DmeClass' || role === 'DmeProperty' ? properties.clauseRef : properties.name);
					const rowKey = rowKeyOf({ tableNumber: tableNumberList[0], rowText });
					if (stableIdByRowKey.has(rowKey)) {
						faultList.push(`nodes '${stableIdByRowKey.get(rowKey)}' and '${stableId}' both claim source row ${rowKey}: one row is one node`);
						return;
					}
					stableIdByRowKey.set(rowKey, stableId);
					statements.set(`node|${rowKey}`, {});
					String(properties.sourceErratum === undefined ? '' : properties.sourceErratum).split(',').filter((erratumId) => erratumId !== '').forEach((erratumId) => statements.set(`erratum|${rowKey}|${erratumId}`, {}));
					if (properties.referencedNotes !== undefined) {
						String(properties.referencedNotes).split('\n').forEach((noteLine) => {
							const noteMatch = noteLine.match(GRAPH_NOTE_LINE_REGEX);
							if (noteMatch === null) {
								faultList.push(`node '${stableId}' carries a referencedNotes line that is not 'NOTE n—text': ${JSON.stringify(noteLine.slice(0, 60))}`);
								return;
							}
							statements.set(`note|${rowKey}|${noteMatch[1]}|${noteMatch[2]}`, {});
						});
					}
					if (role === 'DmeSupport') {
						cellStatementsOf({ oneNode, tableNumber: tableNumberList[0], propertyNameByHeader: NAMESPACE_TABLE_GRAPH_PROPERTY_NAME_BY_HEADER });
						return;
					}
					if (role === 'DmeOptionSet') {
						statements.set(`caption|${tableNumberList[0]}|${properties.name}`, {});
						statements.set(`heading|${tableNumberList[0]}|${properties.sectionHeading}`, {});
						return;
					}
					tableNumberList.forEach((tableNumber) => cellStatementsOf({ oneNode, tableNumber, propertyNameByHeader: GRAPH_PROPERTY_NAME_BY_HEADER }));
				});

				// EDGE READINGS: each structural edge as the statement the source tables make of it (a registry by edge type and end roles)
				const termNamespaceReading = ({ fromNode, toNode, locator }) => {
					const tableNumberList = tableNumberListOf(fromNode);
					return locator !== TERM_NAMESPACE_LOCATOR || tableNumberList.length !== 2
						? { fault: `REFERENCES ${fromNode.stableId} -> ${toNode.stableId} has locator ${locator}, not ${TERM_NAMESPACE_LOCATOR}, or its node names no Clause 8 table` }
						: { statementText: `structure|termNamespace|${tableNumberList[1]}|${fromNode.properties.name}|${toNode.properties.name}` };
				};
				const ownerNameOf = (childNode) => (ownerOf(childNode) === undefined ? '(no owner)' : ownerOf(childNode).properties.name);
				const edgeReadingByKey = {
					[`HAS_CLASS|${ROOT_ROLE}|DmeClass`]: ({ toNode }) => ({ statementText: `structure|class|${toNode.properties.name}` }),
					[`HAS_SUPPORT|${ROOT_ROLE}|DmeSupport`]: ({ toNode }) => ({ statementText: `structure|namespace|${toNode.properties.name}` }),
					'HAS_PROPERTY|DmeClass|DmeProperty': ({ fromNode, toNode }) => ({ statementText: `structure|property|${fromNode.properties.name}|${toNode.properties.name}` }),
					'HAS_OPTION_SET|DmeProperty|DmeOptionSet': ({ fromNode }) => ({ statementText: `structure|optionSet|${ownerNameOf(fromNode)}|${fromNode.properties.name}` }),
					'HAS_VALUE|DmeOptionSet|DmeOptionValue': ({ fromNode, toNode }) => {
						const propertyNode = ownerOf(fromNode);
						return propertyNode === undefined
							? { fault: `option set '${fromNode.stableId}' has no property owner` }
							: { statementText: `structure|optionValue|${ownerNameOf(propertyNode)}|${propertyNode.properties.name}|${toNode.properties.name}` };
					},
					'REFERENCES|DmeClass|DmeSupport': termNamespaceReading,
					'REFERENCES|DmeProperty|DmeSupport': termNamespaceReading,
					'REFERENCES|DmeOptionValue|DmeSupport': termNamespaceReading,
				};
				graph.edges.forEach((oneEdge) => {
					const fromNode = nodeById[oneEdge.fromStableId];
					const toNode = nodeById[oneEdge.toStableId];
					if (fromNode === undefined || toNode === undefined) {
						faultList.push(`edge ${oneEdge.type} ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has an endpoint the read did not return`);
						return;
					}
					if (NOT_SOURCE_ROLE_LIST.indexOf(fromNode.role) !== -1 || NOT_SOURCE_ROLE_LIST.indexOf(toNode.role) !== -1) {
						return;
					}
					// AMENDMENT 3, R3: an edge carries exactly the properties its type declares, with the declared values
					const expectedEdgeProperties = EDGE_PROPERTY_EXPECTATION_BY_TYPE[oneEdge.type] || {};
					const edgeProperties = oneEdge.properties === undefined ? {} : oneEdge.properties;
					const departingEdgePropertyName = Object.keys(edgeProperties).concat(Object.keys(expectedEdgeProperties)).find((propertyName) => edgeProperties[propertyName] !== expectedEdgeProperties[propertyName]);
					if (departingEdgePropertyName !== undefined) {
						faultList.push(`edge ${oneEdge.type} ${oneEdge.fromStableId} -> ${oneEdge.toStableId} carries ${departingEdgePropertyName} ${JSON.stringify(edgeProperties[departingEdgePropertyName])}, where its type declares ${JSON.stringify(expectedEdgeProperties[departingEdgePropertyName])}`);
					}
					const edgeReading = edgeReadingByKey[`${oneEdge.type}|${fromNode.role}|${toNode.role}`];
					if (edgeReading === undefined) {
						faultList.push(`edge ${oneEdge.type} (${fromNode.role} -> ${toNode.role}) ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has no reading`);
						return;
					}
					const readingResult = edgeReading({ fromNode, toNode, locator: oneEdge.properties === undefined ? undefined : oneEdge.properties.locator });
					if (readingResult.fault !== undefined) {
						faultList.push(readingResult.fault);
						return;
					}
					statements.set(readingResult.statementText, {});
				});
				if (faultList.length > 0) {
					callback('', { fault: `${faultList.length} emission fault(s); first: ${faultList[0]}` });
					return;
				}
				callback('', { statements, stats: { nodeCount: graph.nodes.length, edgeCount: graph.edges.length, statementCount: statements.size, accountedNodeCount: stableIdByRowKey.size } });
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
				'(Clause 6), not the identifiers of SCD\'s own terms (those are Table 11, carried); unreferencedNote is a NOTE no node carries: no ' +
				'definition of its table cites it and the profile attaches it to no namespace (for example the NOTE 1 and NOTE 2 repeated under every ' +
				'property table, and the NOTEs of Table 10); tableCaption is the caption of a table other than 5 and 7 (those two are the Option Set ' +
				'names), checked word for word by the loader against the profile.',
		});

		const semanticValidationLimit =
			'SEMANTIC round trip of the SCD snapshot (1484.20.3-2022.md) over the TABLES and the NOTEs their nodes carry, not the whole document. ' +
			'NODES: every node of a source role is accounted for exactly once by its source row (an orphan, a second node for one row, a stableId ' +
			'or path not the identity rule\'s, a parentId not its owner, wrong labels, a duplicated edge, a second root, a node of another _source and an ' +
			'edge property its type does not declare are emission faults), and every source ' +
			'row is a node statement. PROPERTIES: every node property is a compared statement, a ruled check (labels, parentId, path, crossRefs ' +
			'empty) or a framework field (the kit\'s universal names, stableId, depth, vector fields); any other is an emission fault. STATEMENTS: ' +
			'every present cell of Tables 1 to 9, 11 and 12 to 20, keyed by table, row (Ref, alias or prefix) and header; each NOTE keyed by the ' +
			'node that carries it; each declared erratum on its row; the captions and heading of Tables 5 and 7; the structure (classes, ' +
			'properties, option sets and values, namespaces, each term\'s namespace). A cell an erratum declares absent (D1, D2) is absent on both ' +
			'sides. EXPLICITLY OMITTED and listed: see the omission caveat. NOT modelled: the prose of Clauses 1 to 4, 6, 7 and the running text ' +
			'of 5 and 8, row ORDER, searchText and depth (derived by the framework), and the root\'s provenance fields (the framework\'s; the build ' +
			'records them in its attestation).';

		return { canonicalizeSource, emitFromGraph, semanticValidationLimit, omissionDeclaration };
	};

module.exports = moduleFunction({ moduleName });
