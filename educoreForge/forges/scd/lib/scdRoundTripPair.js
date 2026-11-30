'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdRoundTripPair.js — H4 for the SCD forge bundle (odite P1; DESIGN-scdForge-113026.md §6). A SOURCE-side canonicalizer and a
// GRAPH-side emitter held apart on purpose: the canonicalizer reads only the snapshot's Markdown, with its OWN minimal row reader (it
// shares no code with scdTableLoader.js or scdWalk.js); the emitter reads only the materialized graph. They share the source profile's
// table numbers, header names and errata (data), nothing else. Every value is part of its statement KEY, so the harness's key-only
// diff is also a value diff:
//   cell|<table>|<row>|<header>|<cell text>       every present cell of Tables 1 to 9 and 12 to 20, where <row> is the row's first cell
//                                                 (Ref in a Clause 5 property or class table, the alias elsewhere); an empty cell is ''
//   caption|<table>|<caption>                     the caption of Tables 5 and 7 (the graph's Option Set names)
//   structure|class|<Class>                       a Table 1 row          (graph: HAS_CLASS from the root)
//   structure|property|<Class>|<alias>            a property-table row   (graph: HAS_PROPERTY)
//   structure|optionSet|<Class>|<alias>           a declared Option Set  (graph: HAS_OPTION_SET)
//   structure|optionValue|<Class>|<alias>|<value> an Option Set's row    (graph: HAS_VALUE)
// Explicitly omitted, each statement naming its kind: Table 10 (namespaces "suitable for" application profiles, not used by the
// standard's terms); Table 11 (APPLIED as each term's termCurie, not carried as a table); every other table's caption (checked by the
// loader against the profile, not carried). A cell an erratum declares absent (D1, D2) is not a statement on either side.

const fs = require('fs');
const path = require('path');
const sourceProfile = require('./scdSourceProfile.json');

const ROOT_ROLE = 'DmeStandardRoot';
// layers the source states nothing about, excluded BY ROLE so the exclusion is a stated decision; any other unknown role faults
const NOT_SOURCE_ROLE_LIST = Object.freeze(['DmeEmbedText', 'HubReference', 'HubDefinition']);
const NO_IRI_CELL_TEXT = sourceProfile.noIriCellText;
const OPTION_SET_CAPTION_TABLE_LIST = Object.freeze(sourceProfile.optionSetList.map((oneSet) => oneSet.clause5));
const SOURCE_TABLES_REGEX = /^Table (\d+), Table (\d+)$/;

const OMITTED_KIND = Object.freeze({
	SUITABLE_NAMESPACE_TABLE: 'suitableNamespaceTable',
	NAMESPACE_TABLE_APPLIED: 'namespaceTableApplied',
	TABLE_CAPTION: 'tableCaption',
});
const OMITTED_KIND_PROPERTY_NAME = 'omittedKind';
const OMITTED_TEXT_PROPERTY_NAME = 'text';
const OMITTED_KIND_BY_TABLE_KIND = Object.freeze({ notCarried: OMITTED_KIND.SUITABLE_NAMESPACE_TABLE, namespaceTable: OMITTED_KIND.NAMESPACE_TABLE_APPLIED });
const omitted = (kind, extra) => ({ explicitlyOmitted: true, [OMITTED_KIND_PROPERTY_NAME]: kind, ...(extra || {}) });

// the graph property that restates each header's cell (a Clause 8 IRI or Namespace cell with no term is the no-IRI text)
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
const NO_TERM_HEADER_LIST = Object.freeze(['IRI', 'Namespace']);

const profileTableByNumber = sourceProfile.tableList.reduce((byNumber, oneTable) => ({ ...byNumber, [oneTable.tableNumber]: oneTable }), {});
const cellStatementOf = ({ tableNumber, rowText, header, cellText }) => `cell|${tableNumber}|${rowText}|${header}|${cellText}`;

// minimalTableReadOf — the canonicalizer's OWN reader: { [tableNumber]: { caption, headerList, rowCellListList } } by caption + rows
const minimalTableReadOf = (sourceText) => {
	const captionRegex = new RegExp(sourceProfile.captionPatternSource);
	const readByNumber = {};
	let currentTable = null;
	sourceText.split('\n').forEach((oneLine) => {
		const captionMatch = oneLine.match(captionRegex);
		if (captionMatch !== null) {
			currentTable = { caption: captionMatch[2], headerList: null, rowCellListList: [] };
			readByNumber[Number(captionMatch[1])] = currentTable;
			return;
		}
		if (currentTable === null || !oneLine.startsWith('<tr>')) {
			if (oneLine === '</table>') {
				currentTable = null;
			}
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
		// canonicalizeSource — snapshot 01 → statements (never the graph)
		// -----------------------------------------------------------------
		const canonicalizeSource = ({ snapshotPath, verifiedFileList }, callback) => {
			const sourceFilePath = path.join(snapshotPath, sourceProfile.sourceFileName);
			if (!fs.existsSync(sourceFilePath)) {
				callback(`${moduleName} REFUSED: '${sourceFilePath}' is absent`);
				return;
			}
			const readByNumber = minimalTableReadOf(fs.readFileSync(sourceFilePath, 'utf8'));
			const statements = new Map();
			const missingTable = sourceProfile.tableList.find((oneTable) => readByNumber[oneTable.tableNumber] === undefined);
			if (missingTable !== undefined) {
				callback(`${moduleName} REFUSED: the source captions no Table ${missingTable.tableNumber}`);
				return;
			}
			let shapeFault = '';
			sourceProfile.tableList.forEach((profileTable) => {
				const { tableNumber, tableKind } = profileTable;
				const oneRead = readByNumber[tableNumber];
				if (OPTION_SET_CAPTION_TABLE_LIST.indexOf(tableNumber) !== -1) {
					statements.set(`caption|${tableNumber}|${oneRead.caption}`, {});
				} else {
					statements.set(`caption|${tableNumber}|${oneRead.caption}`, omitted(OMITTED_KIND.TABLE_CAPTION, { [OMITTED_TEXT_PROPERTY_NAME]: oneRead.caption }));
				}
				const omittedKind = OMITTED_KIND_BY_TABLE_KIND[tableKind];
				oneRead.rowCellListList.forEach((cellList) => {
					const rowShapeErratum = sourceProfile.rowShapeErratumList.find((oneErratum) => oneErratum.tableNumber === tableNumber && oneErratum.rowFirstCell === cellList[0]);
					const presentHeaderList = rowShapeErratum === undefined ? oneRead.headerList : oneRead.headerList.filter((oneHeader) => rowShapeErratum.absentHeaderList.indexOf(oneHeader) === -1);
					if (presentHeaderList.length !== cellList.length) {
						shapeFault = shapeFault || `Table ${tableNumber} row '${cellList[0]}' has ${cellList.length} cells for ${presentHeaderList.length} headers`;
						return;
					}
					presentHeaderList.forEach((oneHeader, headerIndex) => {
						const statementText = cellStatementOf({ tableNumber, rowText: cellList[0], header: oneHeader, cellText: cellList[headerIndex] });
						statements.set(statementText, omittedKind === undefined ? {} : omitted(omittedKind, { [OMITTED_TEXT_PROPERTY_NAME]: cellList[headerIndex] }));
					});
				});
			});
			if (shapeFault !== '') {
				callback(`${moduleName} REFUSED: ${shapeFault} (no declared erratum explains it; the forge refuses such a source too)`);
				return;
			}
			// the structure the tables state: classes, each class's properties, the option sets and their values
			const aliasListOf = (tableNumber) => readByNumber[tableNumber].rowCellListList.map((cellList) => cellList[readByNumber[tableNumber].headerList.findIndex((oneHeader) => GRAPH_PROPERTY_NAME_BY_HEADER[oneHeader] === 'name')]);
			aliasListOf(sourceProfile.classTablePair.clause5).forEach((className) => statements.set(`structure|class|${className}`, {}));
			sourceProfile.propertyTablePairList.forEach(({ owningClass, clause5 }) => aliasListOf(clause5).forEach((propertyAlias) => statements.set(`structure|property|${owningClass}|${propertyAlias}`, {})));
			sourceProfile.optionSetList.forEach(({ owningClass, propertyAlias, clause5 }) => {
				statements.set(`structure|optionSet|${owningClass}|${propertyAlias}`, {});
				aliasListOf(clause5).forEach((valueAlias) => statements.set(`structure|optionValue|${owningClass}|${propertyAlias}|${valueAlias}`, {}));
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
				// cellStatementsOf — a node's restatement of its row in one table: every header the table has whose graph property is present
				// (an IRI or Namespace cell is the no-IRI text when the node carries no term)
				const cellStatementsOf = ({ oneNode, tableNumber }) => {
					const profileTable = profileTableByNumber[tableNumber];
					if (profileTable === undefined) {
						fault = `node '${oneNode.stableId}' names Table ${tableNumber}, which the profile does not list`;
						return;
					}
					const { properties } = oneNode;
					const rowHeader = profileTable.headerList[0];
					const rowText = properties[GRAPH_PROPERTY_NAME_BY_HEADER[rowHeader]];
					profileTable.headerList.forEach((oneHeader) => {
						const graphPropertyName = GRAPH_PROPERTY_NAME_BY_HEADER[oneHeader];
						const cellText = properties[graphPropertyName] === undefined && NO_TERM_HEADER_LIST.indexOf(oneHeader) !== -1 && properties.termDescription !== undefined
							? NO_IRI_CELL_TEXT
							: properties[graphPropertyName];
						if (cellText === undefined) {
							return; // an erratum-absent cell, absent on both sides
						}
						statements.set(cellStatementOf({ tableNumber, rowText, header: oneHeader, cellText }), {});
					});
				};
				const tableNumberPairOf = (oneNode) => {
					const tablesMatch = String(oneNode.properties.sourceTables).match(SOURCE_TABLES_REGEX);
					if (tablesMatch === null) {
						fault = `node '${oneNode.stableId}' carries sourceTables ${JSON.stringify(oneNode.properties.sourceTables)}, not 'Table <n>, Table <n>'`;
						return undefined;
					}
					return [Number(tablesMatch[1]), Number(tablesMatch[2])];
				};

				graph.nodes.forEach((oneNode) => {
					const { stableId, role, properties } = oneNode;
					if (role === ROOT_ROLE || NOT_SOURCE_ROLE_LIST.indexOf(role) !== -1) {
						return;
					}
					const tableNumberPair = tableNumberPairOf(oneNode);
					if (tableNumberPair === undefined) {
						return;
					}
					if (role === 'DmeOptionSet') {
						statements.set(`caption|${tableNumberPair[0]}|${properties.name}`, {});
						return;
					}
					if (['DmeClass', 'DmeProperty', 'DmeOptionValue'].indexOf(role) === -1) {
						fault = `node '${stableId}' has role ${role}, which no source table maps to`;
						return;
					}
					tableNumberPair.forEach((tableNumber) => cellStatementsOf({ oneNode, tableNumber }));
				});

				// the structural edges, each read as the statement the source tables make of it (a registry, keyed by edge type and end roles)
				const ownerOf = (childNode, edgeType) => {
					const owningEdge = graph.edges.find((candidateEdge) => candidateEdge.type === edgeType && candidateEdge.toStableId === childNode.stableId);
					return owningEdge === undefined ? undefined : nodeById[owningEdge.fromStableId];
				};
				const edgeReadingByKey = {
					[`HAS_CLASS|${ROOT_ROLE}|DmeClass`]: ({ toNode }) => ({ statementText: `structure|class|${toNode.properties.name}` }),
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
					const edgeReadingKey = `${oneEdge.type}|${fromNode.role}|${toNode.role}`;
					const edgeReading = edgeReadingByKey[edgeReadingKey];
					if (edgeReading !== undefined) {
						const readingResult = edgeReading({ fromNode, toNode });
						if (readingResult.fault !== undefined) {
							fault = readingResult.fault;
							return;
						}
						statements.set(readingResult.statementText, {});
						return;
					}
					fault = `edge ${oneEdge.type} (${fromNode.role} -> ${toNode.role}) ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has no reading`;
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
				'(Clause 6), not the identifiers of SCD\'s own terms; namespaceTableApplied is a cell of Table 11, applied as every term\'s termCurie ' +
				'(<Namespace>:<IRI after the namespace IRI>) and so visible on every term, but not carried as a table; tableCaption is the caption of a ' +
				'table other than 5 and 7 (those two are the Option Set names), checked word for word by the loader against the profile.',
		});

		const semanticValidationLimit =
			'SEMANTIC round trip of SCD snapshot 01 (1484.20.3-2022.md at scd-staging 439f092f) over the statement domain THIS INSTRUMENT MODELS: ' +
			'every present cell of the Clause 5 tables 1 to 9 and the Clause 8 tables 12 to 20, keyed by table, row (Ref or alias) and header, the ' +
			'no-IRI text of the six id rows included; the captions of Tables 5 and 7; the structure the tables state (classes, each class\'s ' +
			'properties, the two option sets and their values), read back from HAS_CLASS, HAS_PROPERTY, HAS_OPTION_SET and HAS_VALUE. A cell an ' +
			'erratum declares absent (D1, D2) is absent on both sides. EXPLICITLY OMITTED and listed: see the omission caveat. NOT modelled: the ' +
			'prose outside the tables, row ORDER, and the values the walk derives (termCurie, schemeIri, an option value\'s clauseRef, sourceTables, ' +
			'sourceErratum, path, depth, searchText) and the root\'s provenance fields (checked by the framework).';

		return { canonicalizeSource, emitFromGraph, semanticValidationLimit, omissionDeclaration };
	};

module.exports = moduleFunction({ moduleName });
