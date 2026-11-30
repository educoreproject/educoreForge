'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// pescldRoundTripPair.js — H4 for the PESC_LD forge bundle (zeroBacklog lane C1; Profile §8.5; ruling Q-Z8: the CSV snapshot is
// the source, canonicalised here; the publisher's TTL is a SECOND oracle, diffed by lib/pescldTtlOracle.js). A SOURCE-side
// canonicalizer and a GRAPH-side emitter held apart on purpose: the canonicalizer reads only the snapshot's CSVs, the emitter only
// the materialized graph. They share the strict CSV tokenizer and the source profile's FILE and COLUMN NAMES, nothing of the walk.
// Every value is part of its statement KEY, so the harness's key-only diff is also a value diff:
//   shape|<shapeID>|declared|true                       a shapes.csv record (graph: the root's HAS_CLASS edge)
//   shape|<shapeID>|<column>|<cellText>                 every non-empty shapes.csv cell (graph: the shape node's properties)
//   shape|<shapeID>|termIri|<iri>                       target expanded by namespaces.csv (an independent expansion here)
//   row|<shapeID>|<propertyID>|shapeID|<shapeID>        a TAP record's shape (graph: the HAS_PROPERTY edge)
//   row|<shapeID>|<propertyID>|<column>|<cellText>      every non-empty single-value TAP cell (graph: the row node)
//   row|<shapeID>|<propertyID>|valueClass|<line>        each valueClass line (graph: crossRefs, locator valueClass)
//   row|<shapeID>|<propertyID>|valueShape|<shapeID>     (graph: the REFERENCES edge, locator valueShape)
//   row|<shapeID>|<propertyID>|valueConstraint|<declared empty>   a constraint type with an empty constraint cell
//   row|<shapeID>|<propertyID>|sourceTab|<file>         each TAP file the record appears in (graph: sourceTabs)
//   row|<shapeID>|<propertyID>|termIri|<iri>            propertyID expanded by namespaces.csv
//   row|<shapeID>|<propertyID>|dmeTextFromNote|<text>   the row's usage note AGAIN, as the DME text field (graph: description;
//                                                       ruling BRONZE_CROWN 2026-10-23: the DME reads description only)
//   resolved|<shapeID>|<propertyID>|<column>|<text>     a column whose records disagree, resolved by the profile's rule
//   picklistValue|<shapeID>|<propertyID>|<value>        each distinct picklist value (graph: HAS_OPTION_SET then HAS_VALUE)
//   picklistRepeat|<shapeID>|<propertyID>|<value>|<n>   a value listed n > 1 times in its cell (graph: listRepeatCount)
//   picklistValueIri|<shapeID>|<propertyID>|<value>|<iri>   a CURIE value expanded by namespaces.csv
// Every node property is accounted for (Build 5a, R22-B-P3; accountedPropertyNameSetByRole below): a property no list names is an
// emission fault, so an unread property can no longer ride through at invented 0. Cross-references are read on every role.
// Explicitly omitted, each statement naming its kind (the omission declaration below): the spreadsheet row number column '0'; the
// raw text of a whitespace-trimmed cell; the namespaces.csv table itself (applied as every termIri, not carried as a table); the
// about.csv package metadata (its url is the root's sourceUrl, a provenance field the framework checks).

const fs = require('fs');
const path = require('path');
const { parseCsvText } = require('./pescldCsvReader');
const sourceProfile = require('./pescldSourceProfile.json');
const pescldForgeDeclaration = require('./pescldForgeDeclaration');
const { universalMintPropertyNameListFor } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'contractGraphKit'));

const LINE_SEPARATOR = '\n';
const DECLARED_EMPTY_TEXT = '<declared empty>';
const CURIE_RE = /^([A-Za-z][A-Za-z0-9]*):(.+)$/;
const SHAPE_STABLE_ID_RE = /^pescld:shape\/([^/]+)$/;
const ROW_STABLE_ID_RE = /^pescld:shape\/([^/]+)\/([^/]+)$/;
const PICKLIST_STABLE_ID_RE = /^pescld:picklist\/([^/]+)\/([^/]+)$/;
const PICKLIST_VALUE_STABLE_ID_RE = /^pescld:picklist\/([^/]+)\/([^/]+)\/([^/]+)$/;
const ROOT_ROLE = 'DmeStandardRoot';
// Layers the source states nothing about, excluded BY ROLE so the exclusion is a stated decision: the framework's embed-text
// nodes, and a hub's cards when this standard ever sits in a graph beside one. Any OTHER unknown role or edge faults by name.
const NOT_SOURCE_ROLE_LIST = Object.freeze(['DmeEmbedText', 'HubReference', 'HubDefinition']);

// the graph reading: which node property states which source column (this instrument's own table, not the walk's)
const SHAPE_PROPERTY_READING_LIST = Object.freeze([
	{ propertyName: 'name', columnName: 'label', valueKind: 'text' },
	{ propertyName: 'termCurie', columnName: 'target', valueKind: 'text' },
	{ propertyName: 'targetType', columnName: 'targetType', valueKind: 'text' },
	{ propertyName: 'shapeComment', columnName: 'comment', valueKind: 'text' },
	{ propertyName: 'shapeClosed', columnName: 'Closed', valueKind: 'boolean' },
	{ propertyName: 'shapeMandatory', columnName: 'mandatory', valueKind: 'boolean' },
	{ propertyName: 'shapeSeverity', columnName: 'severity', valueKind: 'text' },
	{ propertyName: 'shapeNote', columnName: 'Note', valueKind: 'text' },
	{ propertyName: 'termIri', columnName: 'termIri', valueKind: 'text' },
]);
// the DME text: this instrument's own statement that the note column is carried a second time, verbatim, as description
const DME_TEXT_SOURCE_COLUMN_NAME = 'note';
const DME_TEXT_STATEMENT_COLUMN_NAME = 'dmeTextFromNote';

const ROW_PROPERTY_READING_LIST = Object.freeze([
	{ propertyName: 'name', columnName: 'propertyLabel', valueKind: 'text' },
	{ propertyName: 'termCurie', columnName: 'propertyID', valueKind: 'text' },
	{ propertyName: 'termIri', columnName: 'termIri', valueKind: 'text' },
	{ propertyName: 'mandatory', columnName: 'mandatory', valueKind: 'boolean' },
	{ propertyName: 'repeatable', columnName: 'repeatable', valueKind: 'boolean' },
	{ propertyName: 'valueNodeType', columnName: 'valueNodeType', valueKind: 'text' },
	{ propertyName: 'valueDataType', columnName: 'valueDataType', valueKind: 'text' },
	{ propertyName: 'valueConstraintType', columnName: 'valueConstraintType', valueKind: 'text' },
	{ propertyName: 'valueConstraint', columnName: 'valueConstraint', valueKind: 'text' },
	{ propertyName: 'severity', columnName: 'Severity', valueKind: 'text' },
	{ propertyName: 'recUsage', columnName: 'Rec Usage', valueKind: 'text' },
	{ propertyName: 'usageNote', columnName: 'note', valueKind: 'text' },
	{ propertyName: 'description', columnName: DME_TEXT_STATEMENT_COLUMN_NAME, valueKind: 'text' },
]);
const BOOLEAN_TEXT_BY_VALUE = Object.freeze({ true: 'TRUE', false: 'FALSE' });

// ⟪Build 5a, R22-B-P3⟫ EVERY PROPERTY A NODE CARRIES IS ACCOUNTED FOR. Before, a property outside a role's reading list made no
// statement and nothing faulted, so a property no CSV states left the verdict at invented 0. Now each property is one of: a
// reading-list property; a property this emitter reads in its own form (below, by role); a framework field (the names the kit
// mints on every node, contractGraphKit.js universalMintPropertyNameListFor, plus FRAMEWORK_FIELD_REASON_BY_NAME); or a
// derived copy that must equal the property it copies (DERIVED_COPY_ORIGIN_BY_ROLE). Anything else is an emission fault.
const OWN_FORM_PROPERTY_NAME_LIST_BY_ROLE = Object.freeze({
	DmeClass: Object.freeze(['crossRefs']),
	DmeProperty: Object.freeze(['valueConstraintDeclaredEmpty', 'sourceTabs', 'sourceValueConflicts', 'crossRefs']),
	DmeOptionSet: Object.freeze(['crossRefs']),
	DmeOptionValue: Object.freeze(['name', 'listRepeatCount', 'termIri', 'crossRefs']),
});
// a vectorized graph's per-node vector fields: the embed pass stamps embedding and embeddingModelVersion
// (lib/forge-framework/embedPass.js), replay lands them on the node (lib/replay/replay-engine.js buildNodeRow), and a stored
// block row carries embeddingRef in the vector's place. The same three are the trio lib/uri-contract/derivedIndexes.js drops
// from node JSON; that list is not exported, so this copy is pinned to the embed pass by test-pescldRoundTripUnreadProperty.js.
const VECTOR_FIELD_PROPERTY_NAME_LIST = Object.freeze(['embedding', 'embeddingModelVersion', 'embeddingRef']);
const FRAMEWORK_FIELD_REASON_BY_NAME = Object.freeze({
	stableId: 'the graph identity; every statement here is keyed from it',
	depth: 'the finalizer writes it from the ownership tree (contractGraphKit.js, the universal-name comment); not modelled, per the limit text',
	...VECTOR_FIELD_PROPERTY_NAME_LIST.reduce((reasonByName, propertyName) => ({ ...reasonByName, [propertyName]: 'a vector field, not a statement (RT-4; graphDoubleFrom leaves the vector out for the same reason)' }), {}),
});
const DERIVED_COPY_ORIGIN_BY_ROLE = Object.freeze({
	// a picklist value's CURIE is its own text (name); its expansion, termIri, is a compared statement
	DmeOptionValue: Object.freeze({ termCurie: 'name' }),
});
const frameworkFieldNameList = Object.freeze(universalMintPropertyNameListFor({ stableUriPropertyName: pescldForgeDeclaration.stableUriPropertyName }).concat(Object.keys(FRAMEWORK_FIELD_REASON_BY_NAME)));
const accountedPropertyNameSetByRole = Object.freeze({
	DmeClass: new Set(SHAPE_PROPERTY_READING_LIST.map((reading) => reading.propertyName).concat(OWN_FORM_PROPERTY_NAME_LIST_BY_ROLE.DmeClass, frameworkFieldNameList)),
	DmeProperty: new Set(ROW_PROPERTY_READING_LIST.map((reading) => reading.propertyName).concat(OWN_FORM_PROPERTY_NAME_LIST_BY_ROLE.DmeProperty, frameworkFieldNameList)),
	DmeOptionSet: new Set(OWN_FORM_PROPERTY_NAME_LIST_BY_ROLE.DmeOptionSet.concat(frameworkFieldNameList)),
	DmeOptionValue: new Set(OWN_FORM_PROPERTY_NAME_LIST_BY_ROLE.DmeOptionValue.concat(Object.keys(DERIVED_COPY_ORIGIN_BY_ROLE.DmeOptionValue), frameworkFieldNameList)),
});
// null when every property of the node is accounted for and every derived copy equals its origin; otherwise the fault
const unaccountedPropertyFaultOf = ({ stableId, role, properties }) => {
	const unreadPropertyName = Object.keys(properties).find((propertyName) => !accountedPropertyNameSetByRole[role].has(propertyName));
	if (unreadPropertyName !== undefined) {
		return `node '${stableId}' (${role}) carries a property the round trip does not read: '${unreadPropertyName}'; every property is a compared statement, a framework field or a declared derived copy (R22-B-P3)`;
	}
	const copyOriginByName = DERIVED_COPY_ORIGIN_BY_ROLE[role] || {};
	const strayCopyName = Object.keys(copyOriginByName).find((copyName) => properties[copyName] !== undefined && properties[copyName] !== properties[copyOriginByName[copyName]]);
	return strayCopyName === undefined ? null : `node '${stableId}' (${role}) carries '${strayCopyName}' ${JSON.stringify(properties[strayCopyName])}, a declared copy of '${copyOriginByName[strayCopyName]}' ${JSON.stringify(properties[copyOriginByName[strayCopyName]])}, and the two differ (R22-B-P3)`;
};
const crossRefStatementKeyListOf = ({ prefixText, properties }) => JSON.parse(properties.crossRefs || '[]').map((oneCrossRef) => `${prefixText}|${oneCrossRef.locator}|${oneCrossRef.raw}`);

// the source columns a TAP statement is NOT made from directly (their statements have their own forms above)
const TAP_COLUMN_WITH_OWN_FORM_LIST = Object.freeze(['0', 'shapeID', 'propertyID', 'valueClass', 'valueShape', 'valueConstraint']);

const OMITTED_KIND = Object.freeze({
	SPREADSHEET_ROW_NUMBER: 'spreadsheetRowNumber',
	WHITESPACE_TRIMMED: 'whitespaceTrimmed',
	NAMESPACE_TABLE: 'namespaceTable',
	PACKAGE_METADATA: 'packageMetadata',
});
const OMITTED_KIND_PROPERTY_NAME = 'omittedKind';
const OMITTED_TEXT_PROPERTY_NAME = 'text';
const omitted = (kind, extra) => ({ explicitlyOmitted: true, [OMITTED_KIND_PROPERTY_NAME]: kind, ...(extra || {}) });

const moduleFunction =
	({ moduleName } = {}) =>
	({ ruleModulePath }) => {
		// -----------------------------------------------------------------
		// canonicalizeSource — the snapshot's CSVs → statements (never the graph)
		// -----------------------------------------------------------------
		const canonicalizeSource = ({ snapshotPath, verifiedFileList }, callback) => {
			const readFile = (sourceFileName) => parseCsvText({ csvText: fs.readFileSync(path.join(snapshotPath, sourceFileName), 'utf8'), sourceFileName });
			const fileNameList = [sourceProfile.shapeFileName, sourceProfile.namespaceFileName, sourceProfile.packageMetadataFileName].concat(sourceProfile.tapFileNameList);
			const readByFileName = fileNameList.reduce((byName, fileName) => ({ ...byName, [fileName]: readFile(fileName) }), {});
			const refusedFileName = fileNameList.find((fileName) => readByFileName[fileName].refusalText !== undefined);
			if (refusedFileName !== undefined) {
				callback(readByFileName[refusedFileName].refusalText);
				return;
			}
			const statements = new Map();
			const recordObjectListOf = (fileName) => readByFileName[fileName].recordList.map((oneRecord) => ({
				cellByColumnName: readByFileName[fileName].headerList.reduce((byName, columnName, columnIndex) => ({ ...byName, [columnName]: oneRecord.cellList[columnIndex] }), {}),
				fileName,
				lineNumber: oneRecord.lineNumber,
			}));
			// trimmed — a cell's text with surrounding whitespace removed; the raw text is an omitted statement of its own
			const trimmed = ({ rawText, fileName, lineNumber, columnName }) => {
				const trimmedText = rawText.trim();
				if (trimmedText !== rawText) {
					statements.set(`whitespace|${fileName}|${lineNumber}|${columnName}|${rawText}`, omitted(OMITTED_KIND.WHITESPACE_TRIMMED, { [OMITTED_TEXT_PROPERTY_NAME]: rawText }));
				}
				return trimmedText;
			};

			// namespaces.csv: applied below, its rows omitted as a table
			const namespaceIriByPrefix = {};
			readByFileName[sourceProfile.namespaceFileName].recordList.forEach((oneRecord) => {
				namespaceIriByPrefix[oneRecord.cellList[0]] = oneRecord.cellList[1];
				statements.set(`namespace|${oneRecord.cellList.join('|')}`, omitted(OMITTED_KIND.NAMESPACE_TABLE));
			});
			const iriOf = (curieText) => {
				const curieMatch = curieText.match(CURIE_RE);
				return curieMatch === null || namespaceIriByPrefix[curieMatch[1]] === undefined ? undefined : `${namespaceIriByPrefix[curieMatch[1]]}${curieMatch[2]}`;
			};
			// about.csv: no header line, every record is metadata
			const metadataRead = readByFileName[sourceProfile.packageMetadataFileName];
			[metadataRead.headerList].concat(metadataRead.recordList.map((oneRecord) => oneRecord.cellList))
				.forEach((cellList) => statements.set(`package|${cellList.join('|')}`, omitted(OMITTED_KIND.PACKAGE_METADATA)));

			// shapes.csv
			recordObjectListOf(sourceProfile.shapeFileName).forEach(({ cellByColumnName, fileName, lineNumber }) => {
				const shapeID = cellByColumnName.shapeID;
				statements.set(`shape|${shapeID}|declared|true`, {});
				Object.keys(cellByColumnName).filter((columnName) => columnName !== 'shapeID').forEach((columnName) => {
					const cellText = trimmed({ rawText: cellByColumnName[columnName], fileName, lineNumber, columnName });
					if (cellText !== '') {
						statements.set(`shape|${shapeID}|${columnName}|${cellText}`, {});
					}
					if (columnName === 'target' && cellText !== '' && iriOf(cellText) !== undefined) {
						statements.set(`shape|${shapeID}|termIri|${iriOf(cellText)}`, {});
					}
				});
			});

			// the TAP files: statements per record; a pair's records that disagree in a column are resolved by the profile's rule
			const cellTextListByPairColumn = {};
			sourceProfile.tapFileNameList.forEach((tapFileName) => recordObjectListOf(tapFileName).forEach(({ cellByColumnName, fileName, lineNumber }) => {
				const shapeID = cellByColumnName.shapeID;
				const propertyID = trimmed({ rawText: cellByColumnName.propertyID, fileName, lineNumber, columnName: 'propertyID' });
				const rowPrefix = `row|${shapeID}|${propertyID}`;
				statements.set(`${rowPrefix}|shapeID|${shapeID}`, {});
				statements.set(`${rowPrefix}|sourceTab|${fileName}`, {});
				statements.set(`${rowPrefix}|propertyID|${propertyID}`, {});
				if (iriOf(propertyID) !== undefined) {
					statements.set(`${rowPrefix}|termIri|${iriOf(propertyID)}`, {});
				}
				if (cellByColumnName['0'] !== '') {
					statements.set(`rowNumber|${fileName}|${lineNumber}|${cellByColumnName['0']}`, omitted(OMITTED_KIND.SPREADSHEET_ROW_NUMBER));
				}
				Object.keys(cellByColumnName).filter((columnName) => TAP_COLUMN_WITH_OWN_FORM_LIST.indexOf(columnName) === -1).forEach((columnName) => {
					const cellText = trimmed({ rawText: cellByColumnName[columnName], fileName, lineNumber, columnName });
					const pairColumnId = `${shapeID}|${propertyID}|${columnName}`;
					cellTextListByPairColumn[pairColumnId] = (cellTextListByPairColumn[pairColumnId] || []).concat([cellText]);
					if (cellText !== '') {
						statements.set(`${rowPrefix}|${columnName}|${cellText}`, {});
					}
					if (cellText !== '' && columnName === DME_TEXT_SOURCE_COLUMN_NAME) {
						statements.set(`${rowPrefix}|${DME_TEXT_STATEMENT_COLUMN_NAME}|${cellText}`, {});
					}
				});
				const valueShapeText = trimmed({ rawText: cellByColumnName.valueShape, fileName, lineNumber, columnName: 'valueShape' });
				if (valueShapeText !== '') {
					statements.set(`${rowPrefix}|valueShape|${valueShapeText}`, {});
				}
				const lineListOf = (columnName) => (cellByColumnName[columnName] === '' ? [] : cellByColumnName[columnName].split(LINE_SEPARATOR).map((rawLine) => trimmed({ rawText: rawLine, fileName, lineNumber, columnName })));
				lineListOf('valueClass').forEach((oneLine) => statements.set(`${rowPrefix}|valueClass|${oneLine}`, {}));
				const constraintType = cellByColumnName.valueConstraintType.trim();
				if (constraintType !== '' && cellByColumnName.valueConstraint === '') {
					statements.set(`${rowPrefix}|valueConstraint|${DECLARED_EMPTY_TEXT}`, {});
				} else if (constraintType === 'picklist') {
					const valueLineList = lineListOf('valueConstraint');
					valueLineList.forEach((valueText) => {
						statements.set(`picklistValue|${shapeID}|${propertyID}|${valueText}`, {});
						const repeatCount = valueLineList.filter((oneLine) => oneLine === valueText).length;
						if (repeatCount > 1) {
							statements.set(`picklistRepeat|${shapeID}|${propertyID}|${valueText}|${repeatCount}`, {});
						}
						if (iriOf(valueText) !== undefined) {
							statements.set(`picklistValueIri|${shapeID}|${propertyID}|${valueText}|${iriOf(valueText)}`, {});
						}
					});
				} else if (cellByColumnName.valueConstraint !== '') {
					statements.set(`${rowPrefix}|valueConstraint|${trimmed({ rawText: cellByColumnName.valueConstraint, fileName, lineNumber, columnName: 'valueConstraint' })}`, {});
				}
			}));
			// a disagreement among a pair's stating records: both texts are statements above; the profile's resolution is one more
			sourceProfile.conflictResolutionList.forEach((oneResolution) => {
				const cellTextList = cellTextListByPairColumn[`${oneResolution.shapeID}|${oneResolution.propertyID}|${oneResolution.columnName}`] || [];
				if (cellTextList.filter((oneText, textIndex) => cellTextList.indexOf(oneText) === textIndex).length > 1) {
					statements.set(`resolved|${oneResolution.shapeID}|${oneResolution.propertyID}|${oneResolution.columnName}|${oneResolution.resolvedCellText}`, {});
				}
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
				// EVERY NODE ONCE (F-10, Build 5a-2): a picklist value's statements are placed by its NAME under the shape and property
				// its stableId names and set into a Map, so a second value node with that name (a same-content copy under a new stableId)
				// stated the original's statements; a shape is stated only by its HAS_CLASS edge and a picklist only by its values, so
				// one no edge reaches produced nothing. Each value claims its place once; every source node must produce a statement.
				const producingStableIdSet = new Set();
				const claimingStableIdByPlace = new Map();
				const claimFaultTextList = [];
				const claimPlace = (placeText, stableId) => {
					const claimingStableId = claimingStableIdByPlace.get(placeText);
					if (claimingStableId === undefined) {
						claimingStableIdByPlace.set(placeText, stableId);
						return;
					}
					if (claimingStableId !== stableId) {
						claimFaultTextList.push(`'${placeText}' is stood for by two graph nodes, '${claimingStableId}' and '${stableId}'`);
					}
				};
				const readingStatement = ({ prefixText, reading, properties }) => {
					const propertyValue = properties[reading.propertyName];
					if (propertyValue === undefined) {
						return;
					}
					const cellText = reading.valueKind === 'boolean' ? BOOLEAN_TEXT_BY_VALUE[propertyValue] : `${propertyValue}`;
					statements.set(`${prefixText}|${reading.columnName}|${cellText}`, {});
				};
				graph.nodes.forEach((oneNode) => {
					const { stableId, role, properties } = oneNode;
					if (role === ROOT_ROLE || NOT_SOURCE_ROLE_LIST.indexOf(role) !== -1) {
						return;
					}
					if (accountedPropertyNameSetByRole[role] !== undefined && fault === undefined) {
						fault = unaccountedPropertyFaultOf({ stableId, role, properties }) || undefined;
					}
					if (role === 'DmeClass') {
						const shapeMatch = stableId.match(SHAPE_STABLE_ID_RE);
						if (shapeMatch === null) {
							fault = `shape node '${stableId}' does not read as pescld:shape/<shapeID>`;
							return;
						}
						SHAPE_PROPERTY_READING_LIST.forEach((reading) => readingStatement({ prefixText: `shape|${shapeMatch[1]}`, reading, properties }));
						crossRefStatementKeyListOf({ prefixText: `shape|${shapeMatch[1]}`, properties }).forEach((statementKey) => statements.set(statementKey, {}));
						return;
					}
					if (role === 'DmeProperty') {
						const rowMatch = stableId.match(ROW_STABLE_ID_RE);
						if (rowMatch === null) {
							fault = `row node '${stableId}' does not read as pescld:shape/<shapeID>/<propertyID>`;
							return;
						}
						const rowPrefix = `row|${rowMatch[1]}|${rowMatch[2]}`;
						producingStableIdSet.add(stableId);
						ROW_PROPERTY_READING_LIST.forEach((reading) => readingStatement({ prefixText: rowPrefix, reading, properties }));
						if (properties.valueConstraintDeclaredEmpty === true) {
							statements.set(`${rowPrefix}|valueConstraint|${DECLARED_EMPTY_TEXT}`, {});
						}
						JSON.parse(properties.sourceTabs || '[]').forEach((tabFileName) => statements.set(`${rowPrefix}|sourceTab|${tabFileName}`, {}));
						JSON.parse(properties.sourceValueConflicts || '[]').forEach((oneConflict) => {
							Object.keys(oneConflict.cellTextBySourceFileName).forEach((tabFileName) => statements.set(`${rowPrefix}|${oneConflict.columnName}|${oneConflict.cellTextBySourceFileName[tabFileName]}`, {}));
							statements.set(`resolved|${rowMatch[1]}|${rowMatch[2]}|${oneConflict.columnName}|${oneConflict.resolvedCellText}`, {});
						});
						JSON.parse(properties.crossRefs || '[]').forEach((oneCrossRef) => statements.set(`${rowPrefix}|${oneCrossRef.locator}|${oneCrossRef.raw}`, {}));
						return;
					}
					if (role === 'DmeOptionSet') {
						const picklistMatch = stableId.match(PICKLIST_STABLE_ID_RE);
						if (picklistMatch === null) {
							fault = `picklist node '${stableId}' does not read as pescld:picklist/<shapeID>/<propertyID>`;
							return;
						}
						crossRefStatementKeyListOf({ prefixText: `picklist|${picklistMatch[1]}|${picklistMatch[2]}`, properties }).forEach((statementKey) => statements.set(statementKey, {}));
						return; // its values are read off its HAS_VALUE edges; its name is the row's label (derived)
					}
					if (role === 'DmeOptionValue') {
						const valueMatch = stableId.match(PICKLIST_VALUE_STABLE_ID_RE);
						if (valueMatch === null) {
							fault = `picklist value node '${stableId}' does not read as pescld:picklist/<shapeID>/<propertyID>/<value>`;
							return;
						}
						claimPlace(`picklistValue|${valueMatch[1]}|${valueMatch[2]}|${properties.name}`, stableId);
						if (properties.listRepeatCount !== undefined) {
							statements.set(`picklistRepeat|${valueMatch[1]}|${valueMatch[2]}|${properties.name}|${properties.listRepeatCount}`, {});
						}
						if (properties.termIri !== undefined) {
							statements.set(`picklistValueIri|${valueMatch[1]}|${valueMatch[2]}|${properties.name}|${properties.termIri}`, {});
						}
						crossRefStatementKeyListOf({ prefixText: `picklistValueCrossRef|${valueMatch[1]}|${valueMatch[2]}|${properties.name}`, properties }).forEach((statementKey) => statements.set(statementKey, {}));
						return;
					}
					fault = `node '${stableId}' has role ${role}, which no source record maps to`;
				});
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
					if (edgeReadingKey === `HAS_CLASS|${ROOT_ROLE}|DmeClass`) {
						producingStableIdSet.add(toNode.stableId);
						statements.set(`shape|${toNode.stableId.match(SHAPE_STABLE_ID_RE)[1]}|declared|true`, {});
						return;
					}
					if (edgeReadingKey === 'HAS_PROPERTY|DmeClass|DmeProperty') {
						const rowMatch = toNode.stableId.match(ROW_STABLE_ID_RE);
						statements.set(`row|${rowMatch[1]}|${rowMatch[2]}|shapeID|${fromNode.stableId.match(SHAPE_STABLE_ID_RE)[1]}`, {});
						return;
					}
					if (edgeReadingKey === 'REFERENCES|DmeProperty|DmeClass' && oneEdge.properties.locator === 'valueShape') {
						const rowMatch = fromNode.stableId.match(ROW_STABLE_ID_RE);
						statements.set(`row|${rowMatch[1]}|${rowMatch[2]}|valueShape|${toNode.stableId.match(SHAPE_STABLE_ID_RE)[1]}`, {});
						return;
					}
					if (edgeReadingKey === 'HAS_OPTION_SET|DmeProperty|DmeOptionSet') {
						return; // read with HAS_VALUE below, which joins through it
					}
					if (edgeReadingKey === 'HAS_VALUE|DmeOptionSet|DmeOptionValue') {
						const owningRowEdge = graph.edges.find((candidateEdge) => candidateEdge.type === 'HAS_OPTION_SET' && candidateEdge.toStableId === fromNode.stableId);
						if (owningRowEdge === undefined) {
							fault = `picklist '${fromNode.stableId}' has no owning row (no HAS_OPTION_SET edge reaches it)`;
							return;
						}
						const rowMatch = owningRowEdge.fromStableId.match(ROW_STABLE_ID_RE);
						producingStableIdSet.add(fromNode.stableId);
						producingStableIdSet.add(toNode.stableId);
						statements.set(`picklistValue|${rowMatch[1]}|${rowMatch[2]}|${toNode.properties.name}`, {});
						return;
					}
					fault = `edge ${oneEdge.type} (${fromNode.role} -> ${toNode.role}) ${oneEdge.fromStableId} -> ${oneEdge.toStableId} has no reading`;
				});
				const rootNodeList = graph.nodes.filter((oneNode) => oneNode.role === ROOT_ROLE);
				const silentNodeList = graph.nodes.filter((oneNode) => oneNode.role !== ROOT_ROLE && NOT_SOURCE_ROLE_LIST.indexOf(oneNode.role) === -1 && !producingStableIdSet.has(oneNode.stableId)).sort((left, right) => (left.stableId < right.stableId ? -1 : 1));
				const everyNodePartList = claimFaultTextList.slice();
				if (rootNodeList.length > 1) {
					everyNodePartList.push(`the graph holds ${rootNodeList.length} ${ROOT_ROLE} nodes (${rootNodeList.map((oneNode) => `'${oneNode.stableId}'`).join(', ')}); only the first is read`);
				}
				if (silentNodeList.length !== 0) {
					everyNodePartList.push(`${silentNodeList.length} source node(s) produced no statement (first '${silentNodeList[0].stableId}', ${silentNodeList[0].role}): the graph holds what the CSVs do not state there`);
				}
				if (everyNodePartList.length !== 0) {
					callback('', { fault: `the round trip uses every graph node exactly once, and ${everyNodePartList.join('; and ')} (F-10)` });
					return;
				}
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
			textBearingKindList: Object.freeze([OMITTED_KIND.WHITESPACE_TRIMMED]),
			textPropertyName: OMITTED_TEXT_PROPERTY_NAME,
			caveatText:
				'spreadsheetRowNumber is the TAP column 0 (a spreadsheet row number filled on 167 of 270 records, not an identity); whitespaceTrimmed is the raw ' +
				'text of a trimmed cell (2 in snapshot 01: a leading space on one label, a trailing space on one picklist value); namespaceTable is namespaces.csv, ' +
				'applied as every termIri rather than carried as a table; packageMetadata is about.csv (its url is the root sourceUrl).',
		});

		const semanticValidationLimit =
			'SEMANTIC round trip of the PESC_LD v0.0.2 TAP CSV snapshot (shapes.csv and the seven TAP files) over the statement domain THIS INSTRUMENT MODELS: ' +
			'every non-empty cell of every shape record and every TAP record, keyed by (shapeID, propertyID), with the TAP file each record appears in; each ' +
			'valueClass line and each picklist value separately, a repeated picklist value with its count, a constraint type stated with an empty constraint; ' +
			'the expansion of every CURIE term by the package\'s own namespaces.csv; a column whose duplicate records disagree, with both texts and the declared ' +
			'resolution. Structure is read back from the edges (HAS_CLASS, HAS_PROPERTY, REFERENCES valueShape, HAS_OPTION_SET with HAS_VALUE). EXPLICITLY OMITTED ' +
			'and listed: the spreadsheet row-number column, the raw text of whitespace-trimmed cells, the namespaces.csv table, the about.csv package metadata. ' +
			'Every node property is accounted for: a compared statement (cross-references included, on every role), a framework field, or a declared derived ' +
			'copy that must equal its origin (a picklist value\'s termCurie is its name); any other property is an emission fault (Build 5a, R22-B-P3). ' +
			'NOT modelled: record and line ORDER (spreadsheet order, not a statement), a picklist\'s name (it is its row\'s label), derived values (path, depth, ' +
			'searchText, embed texts) and the root\'s provenance fields (checked by the framework). The publisher\'s SHACL TTL is NOT read here: it is the second ' +
			'oracle (lib/pescldTtlOracle.js), diffed against the same graph with a declared departure table.';

		return { canonicalizeSource, emitFromGraph, semanticValidationLimit, omissionDeclaration };
	};

module.exports = moduleFunction({ moduleName });
module.exports.VECTOR_FIELD_PROPERTY_NAME_LIST = VECTOR_FIELD_PROPERTY_NAME_LIST;
