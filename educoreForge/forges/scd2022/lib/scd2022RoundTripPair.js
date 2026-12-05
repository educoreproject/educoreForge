'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scd2022RoundTripPair.js — H4 for the SCD 2022 edition forge (odite P1c). Modelled on forges/scd/lib/scdRoundTripPair.js (untouched).
// A SOURCE-side canonicalizer and a GRAPH-side emitter held apart on purpose. The canonicalizer reads only the snapshot's Markdown,
// with its OWN reader of captions, rows, the colspan NOTE row and headings (it shares no code with scd2022TableLoader.js or
// scd2022Walk.js). The emitter reads only the materialized graph. What both still take from the snapshot's profile is listed in
// README_ValidationCertificate.md.
//
// NODES, NOT ONLY STATEMENTS. Every node of a source role is ACCOUNTED FOR exactly once by its ROW KEY (T<table>|<first cell of its row>,
// or T<table>|vocab for an option set):
//   - each node owns exactly one owning edge of its role (HAS_CLASS, HAS_PROPERTY, HAS_OPTION_SET, HAS_VALUE); an orphan is a FAULT;
//   - two nodes claiming one row key (a copy under another stableId) is a FAULT;
//   - a node whose stableId or path is not the identity rule's for its owners and name is a FAULT;
//   - two edges with the same type and ends are a FAULT.
// Every row of the source is a node| statement, so a node missing from the graph is LOST.
// EVERY PROPERTY IS ACCOUNTED FOR: a node property is read into a statement, checked here against its rule (labels, parentId, path,
// crossRefs), or a declared framework field. Any other property is a FAULT, so a returning termIri or rangeIncludes cannot pass.
//
// Statements (every value is part of its key, so the harness's key-only diff is also a value diff):
//   node|<row key>                                    a source row, as a node
//   cell|<table>|<row>|<header>|<cell text>           every cell of Tables 1 to 9
//   caption|<table>|<caption>, heading|<table>|<text> Tables 5 and 7 (the option sets' names and sectionHeading)
//   note|<row key>|<n>|<text>                         a NOTE carried on THAT node, cited by its definition ("See NOTE n")
//   erratum|<row key>|<id>                            a cell erratum the profile declares for that row (graph: the node's sourceErratum)
//   structure|…                                       classes, properties, option sets and values
// Explicitly omitted, each naming its kind: Table 10's cells (ruling R3); a NOTE no definition cites; every caption but 5 and 7.

const fs = require('fs');
const path = require('path');
const { sourceProfileFor, sourceProfileForKey } = require('./scd2022SourceProfiles');
const scd2022ForgeDeclaration = require('./scd2022ForgeDeclaration');
const { universalMintPropertyNameListFor } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'contractGraphKit'));

const ROOT_ROLE = 'DmeStandardRoot';
// layers the source states nothing about, excluded BY ROLE so the exclusion is a stated decision; any other unknown role faults
const NOT_SOURCE_ROLE_LIST = Object.freeze(['DmeEmbedText', 'HubReference', 'HubDefinition']);
const CAPTION_REGEX = /^<p align="center"><strong>Table (\d+)—([^<]*)<\/strong><\/p>$/;
const HEADING_REGEX = /^#{2,4} (.+)$/;
const OWN_NOTE_ROW_REGEX = /^<tr><td colspan="\d+">(.*)<\/td><\/tr>$/;
const OWN_NOTE_MARKER_REGEX = /NOTE(?: (\d+))?—/;
const NOTE_REFERENCE_REGEX = /See (NOTE \d+(?: and NOTE \d+)*)/;
const NOTE_NUMBER_REGEX = /NOTE (\d+)/g;
const GRAPH_NOTE_LINE_REGEX = /^NOTE (\d+)—(.*)$/;
const SOURCE_TABLES_REGEX = /^Table (\d+)$/;
const OPTION_SET_ROW_TEXT = 'vocab';
const NO_CROSS_REFS_TEXT = '[]';
const STABLE_ID_PREFIX = 'scd2022:';

const OMITTED_KIND = Object.freeze({
	SUITABLE_NAMESPACE_TABLE: 'suitableNamespaceTable',
	UNREFERENCED_NOTE: 'unreferencedNote',
	TABLE_CAPTION: 'tableCaption',
});
const OMITTED_KIND_PROPERTY_NAME = 'omittedKind';
const OMITTED_TEXT_PROPERTY_NAME = 'text';
const omitted = (kind, extra) => ({ explicitlyOmitted: true, [OMITTED_KIND_PROPERTY_NAME]: kind, ...(extra || {}) });

// the graph property that restates each header's cell
const GRAPH_PROPERTY_NAME_BY_HEADER = Object.freeze({
	Ref: 'clauseRef',
	'Class (type)': 'name',
	Property: 'name',
	'Concept/Property': 'name',
	Concept: 'name',
	Definition: 'description',
	Range: 'range',
	'Ord.': 'ordinality',
	'Card.': 'cardinality',
	Domain: 'domain',
});

// ACCOUNTED PROPERTIES, by role. Framework fields: the names the kit mints on every node (contractGraphKit.js), the graph identity,
// the finalizer's depth, and a vectorized graph's vector fields. The rest are read here: into statements, or checked by rule.
const VECTOR_FIELD_PROPERTY_NAME_LIST = Object.freeze(['embedding', 'embeddingModelVersion', 'embeddingRef']);
const FRAMEWORK_FIELD_NAME_LIST = Object.freeze(universalMintPropertyNameListFor({ stableUriPropertyName: scd2022ForgeDeclaration.stableUriPropertyName })
	.concat(['stableId', 'depth', 'crossRefs'], VECTOR_FIELD_PROPERTY_NAME_LIST));
const ROW_READ_PROPERTY_NAME_LIST = Object.freeze(['description', 'referencedNotes', 'sourceTables', 'sourceErratum']);
const READ_PROPERTY_NAME_LIST_BY_ROLE = Object.freeze({
	DmeClass: Object.freeze(['clauseRef'].concat(ROW_READ_PROPERTY_NAME_LIST)),
	DmeProperty: Object.freeze(['clauseRef', 'range', 'ordinality', 'cardinality'].concat(ROW_READ_PROPERTY_NAME_LIST)),
	DmeOptionSet: Object.freeze(['sectionHeading', 'sourceTables']),
	// no clauseRef: an option value's table has no Ref column; Domain and Range are Table 7's headers
	DmeOptionValue: Object.freeze(['domain', 'range'].concat(ROW_READ_PROPERTY_NAME_LIST)),
});
const accountedPropertyNameSetByRole = Object.freeze(Object.keys(READ_PROPERTY_NAME_LIST_BY_ROLE).reduce((byRole, oneRole) => ({ ...byRole, [oneRole]: new Set(READ_PROPERTY_NAME_LIST_BY_ROLE[oneRole].concat(FRAMEWORK_FIELD_NAME_LIST)) }), {}));
// each source role's one owning edge type, and its per-standard label (restated, not imported, so the emitter shares nothing of the walk)
const OWNING_EDGE_TYPE_BY_ROLE = Object.freeze({ DmeClass: 'HAS_CLASS', DmeProperty: 'HAS_PROPERTY', DmeOptionSet: 'HAS_OPTION_SET', DmeOptionValue: 'HAS_VALUE' });
const PER_STANDARD_LABEL_BY_ROLE = Object.freeze({ DmeClass: 'Scd2022Class', DmeProperty: 'Scd2022Property', DmeOptionSet: 'Scd2022OptionSet', DmeOptionValue: 'Scd2022OptionValue' });
const FORGED_NODE_LABEL = 'ForgedNode';
// the labels replay stamps on a block's nodes when it materializes them (lib/vocabulary/graph-contract.js producer-local list)
const REPLAY_BLOCK_LABEL_LIST = Object.freeze(['StandardBase', 'StandardLayer']);
// a bridge's pair-scoped scaffold label (BridgedRelation_<A>_<B>, stripped at finish) lands on a node an edge names, and the round-trip
// stage runs before finish: a label in exactly that declared grammar is ignored like the replay labels; any other faults
const BRIDGE_PAIR_LABEL_RE = new RegExp(require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'graph-contract')).BRIDGE_PAIR_LABEL_PATTERN_SOURCE);
// what every edge may carry, by type (the kit stamps provenanceTier 'structural' on every forge edge); any other is an emission fault
const STRUCTURAL_PROVENANCE_TIER = 'structural';
const EDGE_PROPERTY_EXPECTATION_BY_TYPE = Object.freeze({
	HAS_CLASS: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
	HAS_PROPERTY: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
	HAS_OPTION_SET: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
	HAS_VALUE: Object.freeze({ provenanceTier: STRUCTURAL_PROVENANCE_TIER }),
});

const rowKeyOf = ({ tableNumber, rowText }) => `T${tableNumber}|${rowText}`;
const cellStatementOf = ({ tableNumber, rowText, header, cellText }) => `cell|${tableNumber}|${rowText}|${header}|${cellText}`;

// ownNoteListOf — the canonicalizer's own split of a NOTE row's cell: [{ noteNumber, noteText }]. Its rule: a NOTE runs from its
// 'NOTE n—' marker to the next marker, and its text ends at its last non-space character (the space before the next NOTE, and the
// trailing spaces erratum M1 declares, are markup)
const ownNoteListOf = (cellText) => {
	const partList = cellText.split(OWN_NOTE_MARKER_REGEX);
	const noteList = [];
	for (let partIndex = 1; partIndex < partList.length; partIndex += 2) {
		noteList.push({ noteNumber: partList[partIndex] === undefined ? '' : partList[partIndex], noteText: partList[partIndex + 1].replace(/ +$/, '') });
	}
	return noteList;
};

// ownReadOf — the canonicalizer's OWN reader: { [tableNumber]: { caption, headingText, headerList, rowCellListList, noteList } }
const ownReadOf = (sourceText) => {
	const readByNumber = {};
	let currentTable = null;
	let headingText = '';
	sourceText.split('\n').forEach((oneLine) => {
		const headingMatch = oneLine.match(HEADING_REGEX);
		if (headingMatch !== null) {
			headingText = headingMatch[1];
			return;
		}
		const captionMatch = oneLine.match(CAPTION_REGEX);
		if (captionMatch !== null) {
			currentTable = { caption: captionMatch[2], headingText, headerList: null, rowCellListList: [], noteList: [] };
			readByNumber[Number(captionMatch[1])] = currentTable;
			return;
		}
		if (oneLine === '</table>') {
			currentTable = null;
			return;
		}
		if (currentTable === null || !oneLine.startsWith('<tr>')) {
			return;
		}
		const noteRowMatch = oneLine.match(OWN_NOTE_ROW_REGEX);
		if (noteRowMatch !== null) {
			currentTable.noteList = currentTable.noteList.concat(ownNoteListOf(noteRowMatch[1]));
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
			const missingTableNumber = sourceProfile.tableList.map((oneTable) => oneTable.tableNumber).find((tableNumber) => readByNumber[tableNumber] === undefined);
			if (missingTableNumber !== undefined) {
				callback(`${moduleName} REFUSED: the source captions no Table ${missingTableNumber}`);
				return;
			}
			const notCarriedTableNumberList = sourceProfile.notCarriedTableList.map((oneTable) => oneTable.tableNumber);
			const optionSetTableNumberList = sourceProfile.optionSetList.map((oneSet) => oneSet.tableNumber);
			const nodeTableNumberList = [sourceProfile.classTableNumber].concat(sourceProfile.propertyTableList.map((oneTable) => oneTable.tableNumber), optionSetTableNumberList);
			const statements = new Map();
			let shapeFault = '';
			const carriedNoteNumberSetByTable = {};

			Object.keys(readByNumber).map(Number).forEach((tableNumber) => {
				const oneRead = readByNumber[tableNumber];
				const isNotCarried = notCarriedTableNumberList.indexOf(tableNumber) !== -1;
				const isOptionSetTable = optionSetTableNumberList.indexOf(tableNumber) !== -1;
				const noteTextByNumber = oneRead.noteList.reduce((byNumber, oneNote) => ({ ...byNumber, [oneNote.noteNumber]: oneNote.noteText }), {});
				statements.set(`caption|${tableNumber}|${oneRead.caption}`, isOptionSetTable ? {} : omitted(OMITTED_KIND.TABLE_CAPTION, { [OMITTED_TEXT_PROPERTY_NAME]: oneRead.caption }));
				if (isOptionSetTable) {
					statements.set(`heading|${tableNumber}|${oneRead.headingText}`, {});
					statements.set(`node|${rowKeyOf({ tableNumber, rowText: OPTION_SET_ROW_TEXT })}`, {});
				}
				oneRead.rowCellListList.forEach((cellList) => {
					if (cellList.length !== oneRead.headerList.length) {
						shapeFault = shapeFault || `Table ${tableNumber} row '${cellList[0]}' has ${cellList.length} cells for ${oneRead.headerList.length} headers`;
						return;
					}
					cellList.forEach((cellText, headerIndex) => statements.set(cellStatementOf({ tableNumber, rowText: cellList[0], header: oneRead.headerList[headerIndex], cellText }), isNotCarried ? omitted(OMITTED_KIND.SUITABLE_NAMESPACE_TABLE, { [OMITTED_TEXT_PROPERTY_NAME]: cellText }) : {}));
					if (nodeTableNumberList.indexOf(tableNumber) !== -1) {
						statements.set(`node|${rowKeyOf({ tableNumber, rowText: cellList[0] })}`, {});
					}
					const definitionIndex = oneRead.headerList.indexOf('Definition');
					const referenceMatch = definitionIndex === -1 ? null : cellList[definitionIndex].match(NOTE_REFERENCE_REGEX);
					[...(referenceMatch === null ? [] : referenceMatch[1].matchAll(NOTE_NUMBER_REGEX))].forEach((noteMatch) => {
						carriedNoteNumberSetByTable[tableNumber] = carriedNoteNumberSetByTable[tableNumber] || new Set();
						carriedNoteNumberSetByTable[tableNumber].add(noteMatch[1]);
						statements.set(`note|${rowKeyOf({ tableNumber, rowText: cellList[0] })}|${noteMatch[1]}|${noteTextByNumber[noteMatch[1]]}`, {});
					});
				});
				// every NOTE no definition cites is a declared omission
				oneRead.noteList.filter((oneNote) => carriedNoteNumberSetByTable[tableNumber] === undefined || !carriedNoteNumberSetByTable[tableNumber].has(oneNote.noteNumber))
					.forEach((oneNote) => statements.set(`note|T${tableNumber}|${oneNote.noteNumber}|${oneNote.noteText}`, omitted(OMITTED_KIND.UNREFERENCED_NOTE, { [OMITTED_TEXT_PROPERTY_NAME]: oneNote.noteText })));
			});
			if (shapeFault !== '') {
				callback(`${moduleName} REFUSED: ${shapeFault} (no declared erratum explains it; the forge refuses such a source too)`);
				return;
			}
			// the cell errata the profile declares, each on the row key of the node it stamps
			sourceProfile.cellTextErratumList.forEach((oneErratum) => statements.set(`erratum|${rowKeyOf({ tableNumber: oneErratum.tableNumber, rowText: oneErratum.rowFirstCell })}|${oneErratum.erratumId}`, {}));
			// the structure the tables state
			const nameColumnListOf = (tableNumber) => {
				const nameHeaderIndex = readByNumber[tableNumber].headerList.findIndex((oneHeader) => GRAPH_PROPERTY_NAME_BY_HEADER[oneHeader] === 'name');
				return readByNumber[tableNumber].rowCellListList.map((cellList) => cellList[nameHeaderIndex]);
			};
			nameColumnListOf(sourceProfile.classTableNumber).forEach((className) => statements.set(`structure|class|${className}`, {}));
			sourceProfile.propertyTableList.forEach(({ owningClass, tableNumber }) => nameColumnListOf(tableNumber).forEach((propertyAlias) => statements.set(`structure|property|${owningClass}|${propertyAlias}`, {})));
			sourceProfile.optionSetList.forEach(({ owningClass, propertyAlias, tableNumber }) => {
				statements.set(`structure|optionSet|${owningClass}|${propertyAlias}`, {});
				nameColumnListOf(tableNumber).forEach((valueAlias) => statements.set(`structure|optionValue|${owningClass}|${propertyAlias}|${valueAlias}`, {}));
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
					callback('', { fault: `the graph holds ${rootNodeList.length} ${ROOT_ROLE} nodes (${rootNodeList.map((oneNode) => oneNode.stableId).join(', ')}): one standard has exactly one root` });
					return;
				}
				const rootNode = rootNodeList[0];
				const profileRead = sourceProfileForKey({ snapshotKey: rootNode.properties.snapshotKey });
				if (profileRead.refusalText !== undefined) {
					callback('', { fault: profileRead.refusalText });
					return;
				}
				// the header list of each table comes from the profile of the snapshot the graph says it was forged from (the table SHAPES)
				const headerListByTable = profileRead.sourceProfile.tableList.reduce((byTable, oneTable) => ({ ...byTable, [oneTable.tableNumber]: oneTable.headerList }), {});

				// EDGES FIRST: every edge once (type and ends); each source-role node's owning edges
				const edgeCountByIdentity = new Map();
				const owningEdgeListByChild = new Map();
				graph.edges.forEach((oneEdge) => {
					const edgeIdentity = `${oneEdge.type}|${oneEdge.fromStableId}|${oneEdge.toStableId}`;
					edgeCountByIdentity.set(edgeIdentity, (edgeCountByIdentity.get(edgeIdentity) || 0) + 1);
					const childNode = nodeById[oneEdge.toStableId];
					if (childNode !== undefined && OWNING_EDGE_TYPE_BY_ROLE[childNode.role] === oneEdge.type) {
						owningEdgeListByChild.set(childNode.stableId, (owningEdgeListByChild.get(childNode.stableId) || []).concat([oneEdge]));
					}
				});
				const duplicatedEdgeIdentity = [...edgeCountByIdentity.keys()].find((edgeIdentity) => edgeCountByIdentity.get(edgeIdentity) > 1);
				if (duplicatedEdgeIdentity !== undefined) {
					faultList.push(`edge ${duplicatedEdgeIdentity} appears ${edgeCountByIdentity.get(duplicatedEdgeIdentity)} times: every edge is in the graph once`);
				}
				const ownerOf = (childNode) => {
					const owningEdgeList = owningEdgeListByChild.get(childNode.stableId) || [];
					return owningEdgeList.length === 1 ? nodeById[owningEdgeList[0].fromStableId] : undefined;
				};
				// expectedStableIdOf / expectedPathOf — the identity and path rules restated from the graph's own owners and names
				const expectedStableIdOf = (oneNode) => {
					const ownerNode = ownerOf(oneNode);
					const ownerStableId = ownerNode === undefined ? '(no owner)' : ownerNode.stableId;
					const expectationByRole = {
						DmeClass: () => `${STABLE_ID_PREFIX}${oneNode.properties.name}`,
						DmeProperty: () => `${ownerStableId}/${oneNode.properties.name}`,
						DmeOptionSet: () => `${ownerStableId}/${OPTION_SET_ROW_TEXT}`,
						DmeOptionValue: () => `${ownerStableId}/${oneNode.properties.name}`,
					};
					return expectationByRole[oneNode.role]();
				};
				const expectedPathOf = (oneNode) => {
					const ownerNode = ownerOf(oneNode);
					const ownerPath = ownerNode === undefined || ownerNode.role === ROOT_ROLE ? undefined : ownerNode.properties.path;
					const expectationByRole = {
						DmeClass: () => oneNode.properties.name,
						DmeProperty: () => `${ownerPath}.${oneNode.properties.name}`,
						DmeOptionSet: () => `${ownerPath}.${OPTION_SET_ROW_TEXT}`,
						DmeOptionValue: () => `${ownerPath}.${oneNode.properties.name}`,
					};
					return expectationByRole[oneNode.role]();
				};
				// cellStatementsOf — a node's restatement of its row in its table
				const cellStatementsOf = ({ oneNode, tableNumber }) => {
					const headerList = headerListByTable[tableNumber];
					if (headerList === undefined) {
						faultList.push(`node '${oneNode.stableId}' names Table ${tableNumber}, which snapshot ${rootNode.properties.snapshotKey}'s profile does not list`);
						return;
					}
					const { properties } = oneNode;
					const rowText = properties[GRAPH_PROPERTY_NAME_BY_HEADER[headerList[0]]];
					headerList.forEach((oneHeader) => {
						const cellText = properties[GRAPH_PROPERTY_NAME_BY_HEADER[oneHeader]];
						if (cellText !== undefined) {
							statements.set(cellStatementOf({ tableNumber, rowText, header: oneHeader, cellText }), {});
						}
					});
				};

				// every node of the standard carries the declaration's _source (the root included)
				graph.nodes.filter((oneNode) => NOT_SOURCE_ROLE_LIST.indexOf(oneNode.role) === -1 && oneNode.properties._source !== scd2022ForgeDeclaration.standardSource)
					.forEach((oneNode) => faultList.push(`node '${oneNode.stableId}' carries _source ${JSON.stringify(oneNode.properties._source)}, not '${scd2022ForgeDeclaration.standardSource}'`));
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
						faultList.push(`node '${stableId}' carries crossRefs ${String(properties.crossRefs).slice(0, 80)}: the SCD 2022 forge declares no cross-reference (its bridges relate it to other standards)`);
					}
					// labels are a SET, and replay stamps the block-membership label; any other label is a fault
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
					const ownerStableId = owningEdgeList[0].fromStableId;
					if (properties.parentId !== ownerStableId) {
						faultList.push(`node '${stableId}' has parentId '${properties.parentId}', but its ${OWNING_EDGE_TYPE_BY_ROLE[role]} owner is '${ownerStableId}'`);
					}
					if (stableId !== expectedStableIdOf(oneNode)) {
						faultList.push(`node '${stableId}' is not the identity rule's '${expectedStableIdOf(oneNode)}' for its owner and name`);
					}
					if (properties.path !== expectedPathOf(oneNode)) {
						faultList.push(`node '${stableId}' has path '${properties.path}', not '${expectedPathOf(oneNode)}'`);
					}
					const tablesMatch = String(properties.sourceTables).match(SOURCE_TABLES_REGEX);
					if (tablesMatch === null) {
						faultList.push(`node '${stableId}' carries sourceTables ${JSON.stringify(properties.sourceTables)}, not one 'Table n'`);
						return;
					}
					const tableNumber = Number(tablesMatch[1]);
					const rowText = role === 'DmeOptionSet' ? OPTION_SET_ROW_TEXT : (role === 'DmeClass' || role === 'DmeProperty' ? properties.clauseRef : properties.name);
					const rowKey = rowKeyOf({ tableNumber, rowText });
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
					if (role === 'DmeOptionSet') {
						statements.set(`caption|${tableNumber}|${properties.name}`, {});
						statements.set(`heading|${tableNumber}|${properties.sectionHeading}`, {});
						return;
					}
					cellStatementsOf({ oneNode, tableNumber });
				});

				// EDGE READINGS: each structural edge as the statement the source tables make of it (a registry by edge type and end roles)
				const ownerNameOf = (childNode) => (ownerOf(childNode) === undefined ? '(no owner)' : ownerOf(childNode).properties.name);
				const edgeReadingByTypeAndRoles = {
					[`HAS_CLASS|${ROOT_ROLE}|DmeClass`]: ({ toNode }) => ({ statementText: `structure|class|${toNode.properties.name}` }),
					'HAS_PROPERTY|DmeClass|DmeProperty': ({ fromNode, toNode }) => ({ statementText: `structure|property|${fromNode.properties.name}|${toNode.properties.name}` }),
					'HAS_OPTION_SET|DmeProperty|DmeOptionSet': ({ fromNode }) => ({ statementText: `structure|optionSet|${ownerNameOf(fromNode)}|${fromNode.properties.name}` }),
					'HAS_VALUE|DmeOptionSet|DmeOptionValue': ({ fromNode, toNode }) => {
						const propertyNode = ownerOf(fromNode);
						return propertyNode === undefined
							? { fault: `option set '${fromNode.stableId}' has no property owner` }
							: { statementText: `structure|optionValue|${ownerNameOf(propertyNode)}|${propertyNode.properties.name}|${toNode.properties.name}` };
					},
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
					// an edge carries exactly the properties its type declares, with the declared values
					const expectedEdgeProperties = EDGE_PROPERTY_EXPECTATION_BY_TYPE[oneEdge.type] || {};
					const edgeProperties = oneEdge.properties === undefined ? {} : oneEdge.properties;
					const departingEdgePropertyName = Object.keys(edgeProperties).concat(Object.keys(expectedEdgeProperties)).find((propertyName) => edgeProperties[propertyName] !== expectedEdgeProperties[propertyName]);
					if (departingEdgePropertyName !== undefined) {
						faultList.push(`edge ${oneEdge.type} ${oneEdge.fromStableId} -> ${oneEdge.toStableId} carries ${departingEdgePropertyName} ${JSON.stringify(edgeProperties[departingEdgePropertyName])}, where its type declares ${JSON.stringify(expectedEdgeProperties[departingEdgePropertyName])}`);
					}
					const edgeReading = edgeReadingByTypeAndRoles[`${oneEdge.type}|${fromNode.role}|${toNode.role}`];
					if (edgeReading === undefined) {
						faultList.push(`edge ${oneEdge.type} (${fromNode.role} -> ${toNode.role}) ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has no reading`);
						return;
					}
					const readingResult = edgeReading({ fromNode, toNode });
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
				'suitableNamespaceTable is a cell of Table 10, the "limited set of widely used public namespace schemas" an SCD application profile ' +
				'may draw on (Clause 6), which names no SCD term and is not carried (ruling R3); unreferencedNote is a NOTE no definition of its ' +
				'table cites (for example the NOTE 1 and NOTE 2 repeated under every property table, and Table 10\'s NOTE); tableCaption is the ' +
				'caption of a table other than 5 and 7 (those two are the Option Set names), checked word for word by the loader against the profile.',
		});

		const semanticValidationLimit =
			'SEMANTIC round trip of the SCD 2022 snapshot (1484.20.3-2022.md) over the TABLES and the NOTEs their nodes carry, not the whole ' +
			'document. NODES: every node of a source role is accounted for exactly once by its source row (an orphan, a second node for one row, ' +
			'a stableId or path not the identity rule\'s, a parentId not its owner, wrong labels, a duplicated edge, a second root, a node of another ' +
			'_source and an edge property its type does not declare are emission faults), and every source row is a node statement. PROPERTIES: ' +
			'every node property is a compared statement, a ruled check (labels, parentId, path, crossRefs empty) or a framework field (the kit\'s ' +
			'universal names, stableId, depth, vector fields); any other is an emission fault. STATEMENTS: every cell of Tables 1 to 9, keyed by ' +
			'table, row (Ref or alias) and header; each NOTE keyed by the node that carries it; each declared cell erratum on its row; the captions ' +
			'and heading of Tables 5 and 7; the structure (classes, properties, option sets and values). EXPLICITLY OMITTED and listed: see the ' +
			'omission caveat. NOT modelled: the prose of Clauses 1 to 4, 6 and 7 and the running text of 5, row ORDER, the NOTE row\'s markup ' +
			'whitespace (M1) and the clause numbers inside uncited NOTEs (E4, carried verbatim in the omitted text), searchText and depth (derived ' +
			'by the framework), and the root\'s provenance fields (the framework\'s; the build records them in its attestation).';

		return { canonicalizeSource, emitFromGraph, semanticValidationLimit, omissionDeclaration };
	};

module.exports = moduleFunction({ moduleName });
