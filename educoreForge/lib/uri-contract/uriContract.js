'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// uriContract.js — THE ONE READER AND THE ONE WRITER of uriContract.sqlite, the write-once store that holds all and only what
// recreates and resolves every published EDUcore URI (ML3.1 Part B; PROPOSAL-dataStoreLayout-102626 section 3 and Appendix B).
// The tables are DATA (uriContractSchema.json); what may be written and by whom is DATA (uriContractRules.json).
//
//   openUriContractFile({ uriContractFilePath, accessMode, writerActionName }) → { uriContract } | { error }
//       accessMode 'read' (the file must exist; opened read-only), 'publish' (must exist) or 'create' (must NOT exist: only
//       the seed action creates a file). A writing mode names its writerActionName, one of the publish actions.
//   uriContractFor({ database, accessMode, writerActionName }) → the same, over an INJECTED better-sqlite3 handle
//   uriContractReaderFor({ uriContractFilePath }) → { uriContractReader } | { error }   the READ-ONLY reader lane A's stubResolver
//       kind cases are injected with (AMBER_JOURNEY 2026-10-26): exactly schemaBlockFor, decisionSchemaBlockFor and
//       publishedManifestFor, each returning { error } or its result; licence-held text is the resolver's concern
//
//   READERS (every mode)
//     registryShape()                        → { layerRegistry, agentRegistry }   the layers.json / agents.json shape, rebuilt
//     loadRegistry()                         → lib/layer-registry registryFor(...) over registryShape()
//     decisionSchemaBlockTextFor(hash)       → { frozenText } | { error }        frozenText null when absent; VERIFIED
//     decisionSchemaBlockFor(hash)           → { decisionSchemaBlock } | { error }  the row { hash, pairKey, producerKind, frozenText }
//     ⟪assertionIndex-110226⟫ the single-row reads the resolver answers an assertion or an interpretation from (never the block's text):
//     decisionBlockFormFor(hash)             → { blockForm } | { error }         null when no such block; a held block never indexed is an error
//     assertionRowFor({ decisionBlockHash, assertionIri })  → { assertionRow } | { error }   the first addressable row with that id, or null
//     curatedAssertionRowFor({ decisionBlockHash, assertionIri, layerKey, versionTag }) → { assertionRow } | { error }   by that version's R-c' id
//     elementAssertionRowListFor({ decisionBlockHash, subjectStableIdList }) → { assertionRowList } | { error }   in the block's own order
//     ⟪F-8 R11-H4, TQ D8b⟫ abstentionRowFor({ decisionBlockHash, assertionIri }) → { abstentionRow } | { error }   the abstaining row with
//                                            that id and its record (derivedAbstentionRecords), or null; a file older than that table refuses by name
//     schemaBlockFor(refId)                  → { schemaBlock } | { error }       schemaBlock null when absent; VERIFIED
//     frozenVectorFor(vectorId)              → { frozenVector } | { error }      the vector-store getVector record shape; VERIFIED
//     publishedManifestFor({ publicLabel } | { manifestRefId }) → { publishedManifest } | { error }   null when absent
//     publishedManifestList()                → [{ manifestRefId, publicLabel, publishedAt }] in publication order
//   WRITERS (publish and create modes only; each is ONE transaction, refused whole or written whole)
//     appendAgent(agent)                                         → { alreadyPresent } | { error }
//     appendLayerVersion({ layer, version, decisionSchemaBlockList }) → { alreadyPresent } | { error }
//     appendLayerStatusChange({ layerKey, statusChange })         → { rowId } | { error }
//     appendManifestStatusChange({ manifestRefId, registrationStatus, changedAt, changedBy, note }) → { rowId } | { error }   a NEW
//                                                                    history row for a published manifest (never an UPDATE)
//     publishManifest({ ... , frozenVectorList, decisionSchemaBlockList }) → { alreadyPresent } | { error }   with exactly the
//                                                                    frozen vectors its members reference by embeddingRef, and the
//                                                                    decision schema blocks their edges cite that uriContract lacks
//
// THE RULES THIS MODULE KEEPS, each a refusal by name:
//   * NO UPDATE, NO DELETE. The module issues neither; the schema adds BEFORE UPDATE / BEFORE DELETE triggers on every table, so
//     raw SQL cannot edit the file either. A status change is a new history row.
//   * IDENTITY ROWS ARE INSERTED ONCE. Re-writing an identical identity row answers alreadyPresent; a different row under
//     the same identity is refused (a published thing never changes).
//   * VERIFY ON READ. Every schema block and decision schema block text is re-hashed when read; a mismatch is refused,
//     naming the row. A manifest's refId is recomputed from its members.
//   * THE TABLES CAN NEVER HOLD A REGISTRY THE REGISTRY REFUSES. A layer version or status change is appended by rebuilding
//     the registry with it and passing the whole through lib/layer-registry registryFor before anything is inserted.
//   * NOTHING IS SILENTLY DROPPED. A layer, version, status change or agent field outside uriContractRules.json's closed
//     lists is refused, so the tables equal the registry they were written from.
// PURE over the injected handle and synchronous (better-sqlite3); attemptSql is the ONE boundary where a library exception
// becomes an error string, as in lib/store-fold.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const refuse = require(path.join(__dirname, '..', 'forge-framework', 'refuse'));
const layerRegistryLib = require(path.join(__dirname, '..', 'layer-registry', 'layerRegistry'));
const vocabularyLib = require(path.join(__dirname, '..', 'vocabulary', 'vocabulary'));
const edcUri = require(path.join(__dirname, '..', 'edc-uri', 'edcUri'));
const contentAddress = require(path.join(__dirname, '..', 'content-address', 'content-address'))();
const derivedIndexesLib = require(path.join(__dirname, 'derivedIndexes'));
const { uriContractRelationsFor } = require(path.join(__dirname, 'uriContractRelations'));

const URI_CONTRACT_SCHEMA = require(path.join(__dirname, 'uriContractSchema.json'));
const URI_CONTRACT_RULES = require(path.join(__dirname, 'uriContractRules.json'));
const { LAYER_REGISTRY_SCHEMA } = layerRegistryLib;
const { DECISION_BLOCK_PRODUCER_KIND_LIST, SCHEMA_BLOCK_KINDS } = vocabularyLib;

const sha256Hex = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const isPlainObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
const isNonEmptyString = (candidate) => typeof candidate === 'string' && candidate.length > 0;
const refusalText = (what, where) => refuse.byName({ moduleName, what, where }).message;
const jsonOrNull = (candidate) => (candidate === undefined ? null : JSON.stringify(candidate));
const parsedOrUndefined = (columnText) => (columnText === null || columnText === undefined ? undefined : JSON.parse(columnText));

// attemptSql — the ONE boundary where a better-sqlite3 exception becomes an error string
const attemptSql = (sqlWork) => {
	let result = null;
	let sqlFault = '';
	try {
		result = sqlWork();
	} catch (sqlError) {
		sqlFault = sqlError.message;
	}
	return sqlFault ? { error: sqlFault } : { result };
};

// ---------------------------------------------------------------------
// THE SCHEMA, from uriContractSchema.json
// ---------------------------------------------------------------------

const TABLE_BY_NAME = URI_CONTRACT_SCHEMA.tableList.reduce((soFar, oneTable) => ({ ...soFar, [oneTable.tableName]: oneTable }), {});
const statusListSql = () => LAYER_REGISTRY_SCHEMA.registrationStatusList.map((oneStatus) => `'${oneStatus.replace(/'/g, "''")}'`).join(', ');

const createTableSqlFor = (oneTable) => {
	const columnSqlList = oneTable.columnList.map((oneColumn) => `${oneColumn.columnName} ${oneColumn.sqlType} ${oneColumn.constraintText.replace('<!registrationStatusList!>', statusListSql())}`.trim());
	return `CREATE TABLE ${oneTable.tableName} (\n\t${columnSqlList.concat(oneTable.tableConstraintList).join(',\n\t')}\n)`;
};
const triggerSqlListFor = (oneTable) =>
	['UPDATE', 'DELETE'].map((operationName) => `CREATE TRIGGER ${oneTable.tableName}No${operationName.charAt(0)}${operationName.slice(1).toLowerCase()} BEFORE ${operationName} ON ${oneTable.tableName} BEGIN SELECT RAISE(ABORT, '${URI_CONTRACT_SCHEMA.writeOnceTriggerMessage} (${oneTable.tableName})'); END`);
const triggerNameListFor = (oneTable) => ['Update', 'Delete'].map((operationWord) => `${oneTable.tableName}No${operationWord}`);

// schemaSqlList() → every statement that makes an empty uriContract, in dependency order
const schemaSqlList = () =>
	URI_CONTRACT_SCHEMA.tableList
		.map(createTableSqlFor)
		.concat(URI_CONTRACT_SCHEMA.indexList)
		.concat(URI_CONTRACT_SCHEMA.tableList.reduce((soFar, oneTable) => soFar.concat(triggerSqlListFor(oneTable)), []));

// addAbsentDerivedTables(database) — a file published before a derived table existed gains it, empty, with its write-once triggers and its
// indexes. ADDITIVE ONLY: this creates tables and touches no row and no existing table. A file that lacks an IDENTITY table is left for
// schemaRefusal. Only the actions uriContractRules.json derivedTableAdditionActionNameList names reach this.
const addAbsentDerivedTables = (database) => {
	const heldTableNameSet = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((oneRow) => oneRow.name));
	const absentTableList = URI_CONTRACT_SCHEMA.tableList.filter((oneTable) => !heldTableNameSet.has(oneTable.tableName));
	if (absentTableList.length === 0 || absentTableList.some((oneTable) => oneTable.rowRole !== 'derived')) {
		return {};
	}
	const absentTableNameList = absentTableList.map((oneTable) => oneTable.tableName);
	const statementList = absentTableList.map(createTableSqlFor).concat(URI_CONTRACT_SCHEMA.indexList.filter((oneIndexSql) => absentTableNameList.some((tableName) => oneIndexSql.indexOf(` ON ${tableName}(`) !== -1))).concat(absentTableList.reduce((soFar, oneTable) => soFar.concat(triggerSqlListFor(oneTable)), []));
	return attemptSql(() => database.transaction(() => statementList.forEach((oneStatement) => database.exec(oneStatement)))());
};

// absentDerivedTableNameListOf(database) → the derived tables a file predates (a file published before they existed)
const absentDerivedTableNameListOf = (database) => {
	const heldTableNameSet = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((oneRow) => oneRow.name));
	return URI_CONTRACT_SCHEMA.tableList.filter((oneTable) => oneTable.rowRole === 'derived' && !heldTableNameSet.has(oneTable.tableName)).map((oneTable) => oneTable.tableName);
};

// schemaRefusal(database, { allowAbsentDerivedTables }) → '' | reason: every table with exactly its columns, every write-once trigger present.
// A READER may open a file older than a derived table, whose identity rows are all it ever promised: whatever needs the absent table refuses
// by name when it is asked. A writer may not (publishing into that file would leave a source unindexed)
const schemaRefusal = (database, { allowAbsentDerivedTables } = {}) => {
	const tableExemptionSet = new Set(allowAbsentDerivedTables ? absentDerivedTableNameListOf(database) : []);
	const tableNameList = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((oneRow) => oneRow.name);
	const expectedTableNameList = URI_CONTRACT_SCHEMA.tableList.map((oneTable) => oneTable.tableName);
	const strangerTableList = tableNameList.filter((tableName) => expectedTableNameList.indexOf(tableName) === -1);
	const absentTableList = expectedTableNameList.filter((tableName) => tableNameList.indexOf(tableName) === -1 && !tableExemptionSet.has(tableName));
	if (strangerTableList.length || absentTableList.length) {
		const absentAreDerived = strangerTableList.length === 0 && absentTableList.every((tableName) => TABLE_BY_NAME[tableName].rowRole === 'derived');
		return `the file's tables are not uriContract's (absent: ${absentTableList.join(', ') || 'none'}; not uriContract's: ${strangerTableList.join(', ') || 'none'})${absentAreDerived ? '; only derived tables are absent: graphBuilder -rebuildUriContractIndexes adds and fills them' : ''}`;
	}
	const heldSchemaTableList = URI_CONTRACT_SCHEMA.tableList.filter((oneTable) => !tableExemptionSet.has(oneTable.tableName));
	const columnFault = heldSchemaTableList
		.map((oneTable) => {
			const actual = database.prepare(`PRAGMA table_info(${oneTable.tableName})`).all().map((oneColumn) => oneColumn.name).join(',');
			const expected = oneTable.columnList.map((oneColumn) => oneColumn.columnName).join(',');
			return actual === expected ? '' : `table ${oneTable.tableName} has columns [${actual}], uriContractSchema.json says [${expected}]`;
		})
		.find((oneFault) => oneFault !== '');
	if (columnFault !== undefined) {
		return columnFault;
	}
	const triggerNameSet = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all().map((oneRow) => oneRow.name));
	const absentTriggerList = heldSchemaTableList.reduce((soFar, oneTable) => soFar.concat(triggerNameListFor(oneTable)), []).filter((triggerName) => !triggerNameSet.has(triggerName));
	return absentTriggerList.length ? `the write-once triggers ${absentTriggerList.join(', ')} are absent (a uriContract without them can be edited)` : '';
};

// ---------------------------------------------------------------------
// ROW <-> REGISTRY SHAPE
// ---------------------------------------------------------------------

const unknownFieldOf = (candidate, fieldList) => Object.keys(candidate).find((fieldName) => fieldList.indexOf(fieldName) === -1);

// fieldListRefusal({ layer, version, statusChange, agent }) → '' | reason: a field outside the closed lists is refused
const closedFieldRefusal = ({ candidate, fieldList, label }) => {
	if (!isPlainObject(candidate)) {
		return `${label} is not an object`;
	}
	const unknownField = unknownFieldOf(candidate, fieldList);
	return unknownField === undefined ? '' : `${label} carries the field '${unknownField}', which uriContract does not store (uriContractRules.json: ${fieldList.join(', ')}); it would be dropped, so it is refused`;
};

const layerVersionRowFor = ({ layer, version }) => ({
	layerKey: layer.layerKey,
	versionTag: version.administrationRecord.versionTag,
	contentId: version.administrationRecord.contentId,
	layerKind: layer.layerKind,
	displayName: layer.displayName,
	layerAuthorAgentIri: layer.authorAgentIri,
	standardListJson: JSON.stringify(layer.standardList),
	hubListJson: JSON.stringify(layer.hubList),
	authorAgentIri: version.authorAgentIri,
	registrationAuthorityIri: version.administrationRecord.registrationAuthority,
	registrarIri: version.administrationRecord.registrar,
	submitterAgentIri: version.administrationRecord.submitter,
	publishedAt: version.administrationRecord.publishedAt,
	contentIdBasis: version.contentIdBasis,
	memberListJson: JSON.stringify(version.memberBlockList),
	wholeSetBlockJson: jsonOrNull(version.wholeSetBlock),
	sssomPath: version.sssomPath === undefined ? null : version.sssomPath,
	importRecordJson: jsonOrNull(version.importRecord),
	copiedFromLayerVersion: version.copiedFromLayerVersion === undefined ? null : version.copiedFromLayerVersion,
	note: version.note === undefined ? null : version.note,
});
const publicationStatusRowFor = ({ layer, version }) => ({
	layerKey: layer.layerKey,
	versionTag: version.administrationRecord.versionTag,
	statusChangeKind: 'atPublication',
	registrationStatus: version.registrationStatus,
	supersededByVersionTag: null,
	scoreListJson: jsonOrNull(version.scoreList),
	changedAt: version.administrationRecord.publishedAt,
	changedByAgentIri: version.administrationRecord.submitter,
	note: null,
});
const appendedStatusRowFor = ({ layerKey, statusChange }) => ({
	layerKey,
	versionTag: statusChange.versionTag,
	statusChangeKind: 'appended',
	registrationStatus: statusChange.registrationStatus,
	supersededByVersionTag: statusChange.supersededByVersionTag === undefined ? null : statusChange.supersededByVersionTag,
	scoreListJson: null,
	changedAt: statusChange.changedAt,
	changedByAgentIri: statusChange.changedBy,
	note: statusChange.note === undefined ? null : statusChange.note,
});
const agentRowFor = (agent) => ({
	agentIri: agent.agentIri,
	agentKind: agent.agentKind,
	displayName: agent.displayName,
	description: agent.description === undefined ? null : agent.description,
	homepageIri: agent.homepageIri === undefined ? null : agent.homepageIri,
	aliasIriListJson: jsonOrNull(agent.aliasIriList),
	judgeConfigurationJson: jsonOrNull(agent.judgeConfiguration),
	note: agent.note === undefined ? null : agent.note,
});

// withOptionalFields(base, [[fieldName, columnValue]]) → base plus each field whose column is not NULL
const withOptionalFields = (base, pairList) => pairList.reduce((soFar, [fieldName, columnValue]) => (columnValue === null || columnValue === undefined ? soFar : { ...soFar, [fieldName]: columnValue }), base);

const versionFromRows = ({ versionRow, publicationRow }) =>
	withOptionalFields(
		{
			administrationRecord: { registrationAuthority: versionRow.registrationAuthorityIri, registrar: versionRow.registrarIri, submitter: versionRow.submitterAgentIri, publishedAt: versionRow.publishedAt, contentId: versionRow.contentId, versionTag: versionRow.versionTag },
			registrationStatus: publicationRow.registrationStatus,
			authorAgentIri: versionRow.authorAgentIri,
			contentIdBasis: versionRow.contentIdBasis,
			memberBlockList: JSON.parse(versionRow.memberListJson),
		},
		[
			['wholeSetBlock', parsedOrUndefined(versionRow.wholeSetBlockJson)],
			['sssomPath', versionRow.sssomPath],
			['importRecord', parsedOrUndefined(versionRow.importRecordJson)],
			['copiedFromLayerVersion', versionRow.copiedFromLayerVersion],
			['scoreList', parsedOrUndefined(publicationRow.scoreListJson)],
			['note', versionRow.note],
		],
	);
const statusChangeFromRow = (statusRow) => withOptionalFields({ versionTag: statusRow.versionTag, registrationStatus: statusRow.registrationStatus, changedAt: statusRow.changedAt, changedBy: statusRow.changedByAgentIri }, [['supersededByVersionTag', statusRow.supersededByVersionTag], ['note', statusRow.note]]);
const agentFromRow = (agentRow) => withOptionalFields({ agentIri: agentRow.agentIri, agentKind: agentRow.agentKind, displayName: agentRow.displayName }, [['description', agentRow.description], ['homepageIri', agentRow.homepageIri], ['aliasIriList', parsedOrUndefined(agentRow.aliasIriListJson)], ['judgeConfiguration', parsedOrUndefined(agentRow.judgeConfigurationJson)], ['note', agentRow.note]]);

// FROZEN VECTORS — the same three checks lib/vector-store getVector makes on every read (W-C-12: grammar 2, or grammar 1 for a
// row minted before campaign P3), applied on the way IN as well as on the way out
const FROZEN_VECTOR_DTYPE = 'float32';
const BYTES_PER_FLOAT = 4;
const frozenVectorRefusal = (row) => {
	if (row.dtype !== FROZEN_VECTOR_DTYPE || !Buffer.isBuffer(row.vector) || row.vector.length !== Number(row.dims) * BYTES_PER_FLOAT) {
		return `structure: dtype ${JSON.stringify(row.dtype)} (expected ${FROZEN_VECTOR_DTYPE}), ${Buffer.isBuffer(row.vector) ? row.vector.length : 'no'} bytes for ${row.dims} dims`;
	}
	const NUL = String.fromCharCode(0);
	if (`${row.modelVersion}`.indexOf(NUL) !== -1 || `${row.inputText}`.indexOf(NUL) !== -1) {
		return 'a stored determinant carries a NUL byte';
	}
	const recomputedId = contentAddress.vectorIdForInput({ modelVersion: row.modelVersion, embeddingDims: Number(row.dims), inputText: row.inputText });
	if (recomputedId !== row.vectorId && contentAddress.versionOneVectorIdForInput(row.modelVersion, row.inputText) !== row.vectorId) {
		return `determinants: (modelVersion, dims, inputText) hash to ${recomputedId}, not the vectorId`;
	}
	return contentAddress.vectorHashForBytes(row.vector) === row.vectorHash ? '' : `payload: the vector bytes hash to ${contentAddress.vectorHashForBytes(row.vector)}, not vectorHash ${row.vectorHash}`;
};
const decodedVectorOf = (vectorBuffer, dims) => Array.from({ length: Number(dims) }, (unused, floatIndex) => vectorBuffer.readFloatLE(floatIndex * BYTES_PER_FLOAT));

// embeddingRefListOf(blockText) → every embeddingRef a schema block's node lines carry (each node line parsed, never pattern-matched)
const embeddingRefListOf = (blockText) =>
	blockText
		.split('\n')
		.filter((oneLine) => oneLine.indexOf('"kind":"node"') !== -1 && oneLine.indexOf('"embeddingRef"') !== -1)
		.map((oneLine) => JSON.parse(oneLine).embeddingRef)
		.filter((embeddingRef) => typeof embeddingRef === 'string' && embeddingRef.length > 0);

// decisionBlockHashListOf(blockText) → every decisionBlockHash a schema block's edge lines carry (each edge line parsed): the decision
// schema blocks a published manifest's assertion URIs resolve through
const decisionBlockHashListOf = (blockText) =>
	blockText
		.split('\n')
		.filter((oneLine) => oneLine.indexOf('"kind":"edge"') !== -1 && oneLine.indexOf('"decisionBlockHash"') !== -1)
		.map((oneLine) => JSON.parse(oneLine).properties.decisionBlockHash)
		.filter((hashValue) => Array.isArray(hashValue) && typeof hashValue[0] === 'string')
		.map((hashValue) => hashValue[0]);

// identityRowsEqual(left, right) → the two rows say the same thing, column for column
const identityRowsEqual = (leftRow, rightRow) => Object.keys(rightRow).every((columnName) => (Buffer.isBuffer(rightRow[columnName]) ? Buffer.isBuffer(leftRow[columnName]) && leftRow[columnName].equals(rightRow[columnName]) : leftRow[columnName] === rightRow[columnName]));

// ---------------------------------------------------------------------
// THE STORE, over an injected handle
// ---------------------------------------------------------------------

// ASSERTION_INDEX_SQL_BY_NAME — the single-row reads of the assertion index. INDEXED BY is deliberate: unprompted, SQLite's planner satisfies
// ORDER BY rowOrdinal by walking the primary sequence of the whole block, which is the scan this index exists to end (measured, and gated)
const ASSERTION_INDEX_SQL_BY_NAME = Object.freeze({
	assertionRow: 'SELECT * FROM derivedAssertions INDEXED BY derivedAssertionsByAssertion WHERE decisionBlockHash = ? AND assertionId = ? AND assertionRecordJson IS NOT NULL ORDER BY rowOrdinal LIMIT 1',
	curatedAssertionRow: 'SELECT stored.* FROM derivedCuratedAssertionIds AS curated INDEXED BY derivedCuratedAssertionIdsByAssertion JOIN derivedAssertions AS stored ON stored.decisionBlockHash = curated.decisionBlockHash AND stored.rowOrdinal = curated.rowOrdinal WHERE curated.decisionBlockHash = ? AND curated.assertionId = ? AND curated.layerKey = ? AND curated.versionTag = ? ORDER BY curated.rowOrdinal LIMIT 1',
	elementAssertionRowList: (subjectCount) => `SELECT * FROM derivedAssertions INDEXED BY derivedAssertionsBySubject WHERE decisionBlockHash = ? AND subjectStableId IN (${Array.from({ length: subjectCount }, () => '?').join(', ')}) ORDER BY rowOrdinal`,
	abstainingAssertionRow: 'SELECT * FROM derivedAssertions INDEXED BY derivedAssertionsByAssertion WHERE decisionBlockHash = ? AND assertionId = ? AND assertionRecordJson IS NULL ORDER BY rowOrdinal LIMIT 1',
	abstentionRecord: 'SELECT abstentionRecordJson FROM derivedAbstentionRecords WHERE decisionBlockHash = ? AND rowOrdinal = ?',
});
// ⟪F-8 R11-H4⟫ the derived tables of the abstention records: a file indexed before them still answers everything else, and only what reads them
// refuses, by name, until -rebuildUriContractIndexes adds and fills them
const ABSTENTION_TABLE_NAME_LIST = Object.freeze(['derivedAbstentionSources', 'derivedAbstentionRecords']);
// ⟪hubGeneration phase 0, WORLDLY_CARAFE ruling (2)⟫ the derived tables of the declared correspondences onto forged nodes: the same rule, a file
// indexed before them answers everything else, and only the read that needs them refuses by name until the rebuild adds and fills them
const DECLARED_CORRESPONDENCE_TABLE_NAME_LIST = Object.freeze(['derivedDeclaredCorrespondenceSources', 'derivedDeclaredCorrespondences']);

const insertSqlFor = (tableName, row) => `INSERT INTO ${tableName} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((columnName) => `@${columnName}`).join(', ')})`;

const uriContractFor = ({ database, accessMode, writerActionName } = {}) => {
	const accessRule = URI_CONTRACT_RULES.accessModeByName[accessMode];
	if (!database || accessRule === undefined) {
		return { error: refusalText(`a database handle and an accessMode (${Object.keys(URI_CONTRACT_RULES.accessModeByName).join(', ')}) are required (got ${JSON.stringify(accessMode)})`, 'uriContractFor({ database, accessMode, writerActionName })') };
	}
	if (accessRule.writerActionRequired && URI_CONTRACT_RULES.writerActionNameList.indexOf(writerActionName) === -1) {
		return { error: refusalText(`accessMode '${accessMode}' is for the publish actions only (${URI_CONTRACT_RULES.writerActionNameList.join(', ')}); got writerActionName ${JSON.stringify(writerActionName)}`, 'uriContractRules.json writerActionNameList: nothing else writes the forever store') };
	}
	if (accessMode === 'create' && URI_CONTRACT_RULES.createActionNameList.indexOf(writerActionName) === -1) {
		return { error: refusalText(`'${writerActionName}' may not create a uriContract`, `uriContractRules.json createActionNameList (${URI_CONTRACT_RULES.createActionNameList.join(', ')})`) };
	}
	if (accessMode === 'create') {
		const created = attemptSql(() => database.transaction(() => schemaSqlList().forEach((oneStatement) => database.exec(oneStatement)))());
		if (created.error) {
			return { error: refusalText(`creating the schema: ${created.error}`, 'uriContractSchema.json') };
		}
	}
	const foreignKeys = attemptSql(() => database.pragma('foreign_keys = ON'));
	if (foreignKeys.error || database.pragma('foreign_keys', { simple: true }) !== 1) {
		return { error: refusalText('the connection does not enforce FOREIGN KEYs', 'PRAGMA foreign_keys = ON is required on every uriContract connection') };
	}
	if (accessMode === 'publish' && URI_CONTRACT_RULES.derivedTableAdditionActionNameList.indexOf(writerActionName) !== -1) {
		const added = addAbsentDerivedTables(database);
		if (added.error) {
			return { error: refusalText(`adding the absent derived tables: ${added.error}`, 'uriContractSchema.json') };
		}
	}
	const schemaFault = schemaRefusal(database, { allowAbsentDerivedTables: accessMode === 'read' });
	if (schemaFault) {
		return { error: refusalText(schemaFault, 'a uriContract is created only by -seedUriContractFromRegistryJson, from uriContractSchema.json; nothing here converts or repairs a file') };
	}

	// a read-only open of a file older than a derived table: what needs the table says so, naming the action that adds it
	const absentDerivedTableNameList = absentDerivedTableNameListOf(database);
	const absentDerivedTablesFault = () => (absentDerivedTableNameList.length === 0 ? '' : refusalText(`this uriContract predates the derived tables ${absentDerivedTableNameList.join(', ')}`, 'graphBuilder -rebuildUriContractIndexes adds and fills them'));
	// absentTablesFaultFor(tableNameList) — the same refusal, for a read that needs only the named tables
	const absentTablesFaultFor = (tableNameList) => {
		const absentNeededList = absentDerivedTableNameList.filter((tableName) => tableNameList.indexOf(tableName) !== -1);
		return absentNeededList.length === 0 ? '' : refusalText(`this uriContract predates the derived tables ${absentNeededList.join(', ')}`, 'graphBuilder -rebuildUriContractIndexes adds and fills them');
	};
	const PRE_ABSTENTION_DERIVED_TABLE_NAME_LIST = URI_CONTRACT_SCHEMA.tableList.filter((oneTable) => oneTable.rowRole === 'derived' && ABSTENTION_TABLE_NAME_LIST.indexOf(oneTable.tableName) === -1 && DECLARED_CORRESPONDENCE_TABLE_NAME_LIST.indexOf(oneTable.tableName) === -1).map((oneTable) => oneTable.tableName);

	// ----- READERS
	const registryShape = () => {
		const agentList = database.prepare('SELECT * FROM agents ORDER BY rowid').all().map(agentFromRow);
		const versionRowList = database.prepare('SELECT * FROM layerVersions ORDER BY rowid').all();
		const statusRowList = database.prepare('SELECT * FROM layerStatusChanges ORDER BY rowId').all();
		const publicationRowByVersion = statusRowList.filter((oneRow) => oneRow.statusChangeKind === 'atPublication').reduce((soFar, oneRow) => ({ ...soFar, [`${oneRow.layerKey}\u0000${oneRow.versionTag}`]: oneRow }), {});
		const layerKeyOrderList = [];
		const versionRowListByLayerKey = {};
		versionRowList.forEach((oneRow) => {
			if (versionRowListByLayerKey[oneRow.layerKey] === undefined) {
				versionRowListByLayerKey[oneRow.layerKey] = [];
				layerKeyOrderList.push(oneRow.layerKey);
			}
			versionRowListByLayerKey[oneRow.layerKey].push(oneRow);
		});
		const layerList = layerKeyOrderList.map((layerKey) => {
			const layerVersionRowList = versionRowListByLayerKey[layerKey];
			const latestRow = layerVersionRowList[layerVersionRowList.length - 1];
			return {
				layerKey,
				displayName: latestRow.displayName,
				layerKind: latestRow.layerKind,
				authorAgentIri: latestRow.layerAuthorAgentIri,
				standardList: JSON.parse(latestRow.standardListJson),
				hubList: JSON.parse(latestRow.hubListJson),
				versionList: layerVersionRowList.map((versionRow) => versionFromRows({ versionRow, publicationRow: publicationRowByVersion[`${layerKey}\u0000${versionRow.versionTag}`] })),
				statusChangeList: statusRowList.filter((oneRow) => oneRow.layerKey === layerKey && oneRow.statusChangeKind === 'appended').map(statusChangeFromRow),
			};
		});
		return { layerRegistry: { registrationAuthorityIri: URI_CONTRACT_RULES.registrationAuthorityIri, registrarIri: URI_CONTRACT_RULES.registrarIri, layerList }, agentRegistry: { agentList } };
	};
	const loadRegistry = () => layerRegistryLib.registryFor(registryShape());

	const decisionSchemaBlockTextFor = (decisionSchemaBlockHash) => {
		const row = database.prepare('SELECT frozenText FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?').get(decisionSchemaBlockHash);
		if (row === undefined) {
			return { frozenText: null };
		}
		return sha256Hex(row.frozenText) === decisionSchemaBlockHash ? { frozenText: row.frozenText } : { error: refusalText(`decision schema block ${decisionSchemaBlockHash} fails verify-on-read (its text hashes to ${sha256Hex(row.frozenText)})`, 'a corrupted row is a defect to report; this file is never repaired') };
	};
	// decisionSchemaBlockFor — the whole row (lane A's uriContractReader interface, AMBER_JOURNEY 2026-10-26), verified
	const decisionSchemaBlockFor = (decisionSchemaBlockHash) => {
		const row = database.prepare('SELECT decisionSchemaBlockHash, pairKey, producerKind FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?').get(decisionSchemaBlockHash);
		if (row === undefined) {
			return { decisionSchemaBlock: null };
		}
		const read = decisionSchemaBlockTextFor(decisionSchemaBlockHash);
		return read.error ? read : { decisionSchemaBlock: { ...row, frozenText: read.frozenText } };
	};
	// ⟪assertionIndex-110226⟫ the assertion index: one row, by primary or secondary index, with no block text read
	const assertionRowFrom = (storedRow) => ({ rowOrdinal: storedRow.rowOrdinal, subjectStableId: storedRow.subjectStableId, assertionId: storedRow.assertionId, assertionRecord: storedRow.assertionRecordJson === null ? null : JSON.parse(storedRow.assertionRecordJson), interpretationEntry: storedRow.interpretationEntryJson === null ? null : JSON.parse(storedRow.interpretationEntryJson) });
	// indexReadOf — the one boundary where a stored index row that no longer parses (a corrupted file) becomes an error string
	const indexReadOf = (decisionBlockHash, readWork) => {
		const read = attemptSql(readWork);
		return read.error ? { error: refusalText(`assertion index row of decision block ${decisionBlockHash} does not read (${read.error})`, 'a corrupted row is a defect to report; -rebuildUriContractIndexes names it; this file is never repaired') } : read.result;
	};
	const decisionBlockFormFor = (decisionBlockHash) => {
		if (absentTablesFaultFor(PRE_ABSTENTION_DERIVED_TABLE_NAME_LIST)) {
			return { error: absentTablesFaultFor(PRE_ABSTENTION_DERIVED_TABLE_NAME_LIST) };
		}
		const row = database.prepare('SELECT blockForm, subjectStandardName, subjectStandardVersion, edgeShapeFault, objectSourceVersionJson FROM derivedAssertionBlocks WHERE decisionBlockHash = ?').get(decisionBlockHash);
		if (row !== undefined) {
			return indexReadOf(decisionBlockHash, () => {
				if (row.objectSourceVersionJson !== null) {
					JSON.parse(row.objectSourceVersionJson);
				}
				return { blockForm: row };
			});
		}
		const isHeld = database.prepare('SELECT 1 FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?').get(decisionBlockHash) !== undefined;
		return isHeld ? { error: refusalText(`decision schema block ${decisionBlockHash} is held but was never indexed`, 'graphBuilder -rebuildUriContractIndexes fills a source never indexed') } : { blockForm: null };
	};
	const assertionRowFor = ({ decisionBlockHash, assertionIri }) => {
		const row = database.prepare(ASSERTION_INDEX_SQL_BY_NAME.assertionRow).get(decisionBlockHash, assertionIri);
		return indexReadOf(decisionBlockHash, () => ({ assertionRow: row === undefined ? null : assertionRowFrom(row) }));
	};
	// an id no abstaining row carries is null on every store; only an id that IS an abstention needs the newer tables, and refuses by name without them
	const abstentionRowFor = ({ decisionBlockHash, assertionIri }) => {
		const row = database.prepare(ASSERTION_INDEX_SQL_BY_NAME.abstainingAssertionRow).get(decisionBlockHash, assertionIri);
		if (row === undefined) {
			return { abstentionRow: null };
		}
		if (absentTablesFaultFor(ABSTENTION_TABLE_NAME_LIST)) {
			return { error: absentTablesFaultFor(ABSTENTION_TABLE_NAME_LIST) };
		}
		const recordRow = database.prepare(ASSERTION_INDEX_SQL_BY_NAME.abstentionRecord).get(decisionBlockHash, row.rowOrdinal);
		if (recordRow === undefined) {
			return { error: refusalText(`decision block ${decisionBlockHash} row ${row.rowOrdinal} abstains but has no abstention record`, 'graphBuilder -rebuildUriContractIndexes fills a source never indexed') };
		}
		return indexReadOf(decisionBlockHash, () => ({ abstentionRow: { ...assertionRowFrom(row), abstentionRecord: JSON.parse(recordRow.abstentionRecordJson) } }));
	};
	const curatedAssertionRowFor = ({ decisionBlockHash, assertionIri, layerKey, versionTag }) => {
		const row = database.prepare(ASSERTION_INDEX_SQL_BY_NAME.curatedAssertionRow).get(decisionBlockHash, assertionIri, layerKey, versionTag);
		return indexReadOf(decisionBlockHash, () => ({ assertionRow: row === undefined ? null : assertionRowFrom(row) }));
	};
	const elementAssertionRowListFor = ({ decisionBlockHash, subjectStableIdList }) => {
		const rowList = database.prepare(ASSERTION_INDEX_SQL_BY_NAME.elementAssertionRowList(subjectStableIdList.length)).all(decisionBlockHash, ...subjectStableIdList);
		return indexReadOf(decisionBlockHash, () => ({ assertionRowList: rowList.map(assertionRowFrom) }));
	};
	const schemaBlockFor = (refId) => {
		const row = database.prepare('SELECT * FROM schemaBlocks WHERE refId = ?').get(refId);
		if (row === undefined) {
			return { schemaBlock: null };
		}
		return sha256Hex(row.text) === refId ? { schemaBlock: { ...row, requires: row.requiresJson === null ? null : JSON.parse(row.requiresJson) } } : { error: refusalText(`schema block ${refId} fails verify-on-read (its text hashes to ${sha256Hex(row.text)})`, 'a corrupted row is a defect to report; this file is never repaired') };
	};
	// frozenVectorFor — the record lib/vector-store getVector returns, verified as getVector verifies (structure, determinants, payload)
	const frozenVectorFor = (vectorId) => {
		const row = database.prepare('SELECT * FROM frozenVectors WHERE vectorId = ?').get(vectorId);
		if (row === undefined) {
			return { frozenVector: null };
		}
		const fault = frozenVectorRefusal(row);
		return fault ? { error: refusalText(`frozen vector ${vectorId} fails verify-on-read: ${fault}`, 'a corrupted row is a defect to report; this file is never repaired') } : { frozenVector: { vectorId: row.vectorId, modelVersion: row.modelVersion, dims: row.dims, dtype: row.dtype, inputText: row.inputText, vector: decodedVectorOf(row.vector, row.dims), vectorHash: row.vectorHash } };
	};
	const publishedManifestFor = ({ publicLabel, manifestRefId } = {}) => {
		const row = isNonEmptyString(manifestRefId) ? database.prepare('SELECT * FROM publishedManifests WHERE manifestRefId = ?').get(manifestRefId) : database.prepare('SELECT * FROM publishedManifests WHERE publicLabel = ?').get(publicLabel);
		if (row === undefined) {
			return { publishedManifest: null };
		}
		const memberList = database.prepare('SELECT position, schemaBlockRefId, memberDescription, producedByRecipeName FROM publishedManifestMembers WHERE manifestRefId = ? ORDER BY position').all(row.manifestRefId);
		const recomputedRefId = contentAddress.manifestKeyForMembership(memberList.map((oneMember) => ({ blockId: oneMember.schemaBlockRefId, position: oneMember.position })));
		if (recomputedRefId !== row.manifestRefId) {
			return { error: refusalText(`published manifest ${row.manifestRefId} fails verify-on-read (its members hash to ${recomputedRefId})`, 'a corrupted row is a defect to report; this file is never repaired') };
		}
		const statusChangeList = database.prepare('SELECT * FROM manifestStatusChanges WHERE manifestRefId = ? ORDER BY rowId').all(row.manifestRefId);
		return { publishedManifest: { ...row, defaultLayerByHub: row.defaultLayerByHubJson === null ? null : JSON.parse(row.defaultLayerByHubJson), manifestRecord: JSON.parse(row.manifestRecordJson), ancestorRecordList: JSON.parse(row.ancestorRecordListJson), memberList, statusChangeList, effectiveRegistrationStatus: statusChangeList[statusChangeList.length - 1].registrationStatus } };
	};
	// ⟪TQ ruling Q3⟫ agentRecordFor — the agent's PROFILE (its row) plus a RECORD computed, never stored: every layer version in which
	// it holds a role, that version's effective status and its assertion and abstention counts (summed from derivedLayerVersionCounts,
	// standard scope: the version's own member blocks, counted once at publish and verified by -rebuildUriContractIndexes), the scores
	// recorded with its versions, and its first and last contribution dates
	const countsForVersion = (layerKey, versionTag) => database.prepare("SELECT COALESCE(SUM(mappedCount), 0) AS assertionCount, COALESCE(SUM(abstainedCount), 0) AS abstentionCount, COUNT(*) AS scopeRowCount FROM derivedLayerVersionCounts WHERE layerKey = ? AND versionTag = ? AND countScope = 'standard'").get(layerKey, versionTag);
	const agentRecordFor = (agentIri) => {
		const agentRow = database.prepare('SELECT * FROM agents WHERE agentIri = ?').get(agentIri);
		if (agentRow === undefined) {
			return { agentRecord: null };
		}
		const loaded = loadRegistry();
		if (loaded.error) {
			return loaded;
		}
		const { layerRegistry } = loaded.registry;
		const layersAuthored = [];
		const scores = [];
		const contributionDateList = [];
		for (let layerIndex = 0; layerIndex < layerRegistry.layerList.length; layerIndex++) {
			const oneLayer = layerRegistry.layerList[layerIndex];
			const versionList = [];
			for (let versionIndex = 0; versionIndex < oneLayer.versionList.length; versionIndex++) {
				const oneVersion = oneLayer.versionList[versionIndex];
				const record = oneVersion.administrationRecord;
				const roleList = [['layerAuthor', oneLayer.authorAgentIri], ['versionAuthor', oneVersion.authorAgentIri], ['submitter', record.submitter], ['registrationAuthority', record.registrationAuthority], ['registrar', record.registrar]].filter(([, roleAgentIri]) => roleAgentIri === agentIri).map(([roleName]) => roleName);
				if (roleList.length === 0) {
					continue;
				}
				const counted = countsForVersion(oneLayer.layerKey, record.versionTag);
				if (counted.scopeRowCount === 0) {
					return { error: refusalText(`layer '${oneLayer.layerKey}' version '${record.versionTag}' has no derived counts`, 'graphBuilder -rebuildUriContractIndexes fills a source never indexed') };
				}
				const layerVersionUri = edcUri.mint({ kind: 'layerVersion', layerKey: oneLayer.layerKey, versionTag: record.versionTag }).uri;
				versionList.push({ versionTag: record.versionTag, layerVersionUri, contentId: record.contentId, publishedAt: record.publishedAt, effectiveRegistrationStatus: loaded.registry.effectiveStatusFor({ layerKey: oneLayer.layerKey, versionTag: record.versionTag }).registrationStatus, roleList, assertionCount: counted.assertionCount, abstentionCount: counted.abstentionCount });
				(oneVersion.scoreList || []).forEach((oneScore) => scores.push({ layerVersionUri, ...oneScore }));
				contributionDateList.push(record.publishedAt);
			}
			oneLayer.statusChangeList.filter((oneChange) => oneChange.changedBy === agentIri).forEach((oneChange) => contributionDateList.push(oneChange.changedAt));
			if (versionList.length) {
				layersAuthored.push({ layerKey: oneLayer.layerKey, layerUri: edcUri.mint({ kind: 'layer', layerKey: oneLayer.layerKey }).uri, layerKind: oneLayer.layerKind, displayName: oneLayer.displayName, versionList });
			}
		}
		const sortedDateList = contributionDateList.slice().sort();
		return { agentRecord: { profile: agentFromRow(agentRow), layersAuthored, scores, firstContributionAt: sortedDateList.length ? sortedDateList[0] : null, lastContributionAt: sortedDateList.length ? sortedDateList[sortedDateList.length - 1] : null, recordNote: 'computed from layerVersions and layerStatusChanges at resolution; never stored' } };
	};
	const publishedManifestList = () => database.prepare('SELECT manifestRefId, publicLabel, publishedAt FROM publishedManifests ORDER BY rowid').all();

	// ⟪derived tables⟫ derivedComparisonFor — every identity source's derived rows RECOMPUTED and compared with the stored ones, column for
	// column, in a canonical order. absentSourceList = sources never indexed (only the writer may fill them); differenceList = a stored
	// row set that is not what its source yields (a defect: nothing here changes or removes a row)
	const DERIVED_COLUMN_LIST_BY_TABLE = URI_CONTRACT_SCHEMA.tableList.filter((oneTable) => oneTable.rowRole === 'derived').reduce((soFar, oneTable) => ({ ...soFar, [oneTable.tableName]: oneTable.columnList.map((oneColumn) => oneColumn.columnName) }), {});
	const canonicalRowListText = (tableName, rowList) => rowList.map((oneRow) => JSON.stringify(DERIVED_COLUMN_LIST_BY_TABLE[tableName].map((columnName) => (oneRow[columnName] === undefined ? null : oneRow[columnName])))).sort().join('\n');
	const isCuratedVersion = (oneVersion) => oneVersion.contentIdBasis === 'frozenSetBytes' && oneVersion.wholeSetBlock !== undefined;
	const derivedSourceList = () => {
		const loaded = loadRegistry();
		const layerVersionPairList = loaded.error ? [] : loaded.registry.layerRegistry.layerList.reduce((soFar, oneLayer) => soFar.concat(oneLayer.versionList.map((oneVersion) => ({ layer: oneLayer, version: oneVersion }))), []);
		const versionSourceList = layerVersionPairList.map(({ layer, version }) => ({ sourceKind: 'layerVersion', sourceIdentity: `${layer.layerKey}\u0000${version.administrationRecord.versionTag}`, layer, version }));
		const decisionBlockSourceList = database.prepare('SELECT decisionSchemaBlockHash FROM decisionSchemaBlocks ORDER BY rowid').all().map((oneRow) => ({ sourceKind: 'decisionBlock', sourceIdentity: oneRow.decisionSchemaBlockHash }));
		const curatedVersionSourceList = versionSourceList.filter(({ version }) => isCuratedVersion(version)).map((oneSource) => ({ ...oneSource, sourceKind: 'curatedVersion' }));
		const abstentionSourceList = decisionBlockSourceList.map((oneSource) => ({ ...oneSource, sourceKind: 'decisionBlockAbstentions' }));
		const schemaBlockSourceList = database.prepare('SELECT refId FROM schemaBlocks ORDER BY rowid').all().map((oneRow) => ({ sourceKind: 'schemaBlock', sourceIdentity: oneRow.refId }));
		const declaredCorrespondenceSourceList = schemaBlockSourceList.map((oneSource) => ({ ...oneSource, sourceKind: 'schemaBlockDeclaredCorrespondences' }));
		return { error: loaded.error, sourceList: schemaBlockSourceList.concat(versionSourceList, decisionBlockSourceList, curatedVersionSourceList, abstentionSourceList, declaredCorrespondenceSourceList) };
	};
	// a curated version's ids read ITS OWN row's standardList and hubList, so a later version of the layer can never disturb them
	const curatedVersionRowsFor = ({ layerKey, versionTag, wholeSetBlock, standardList, hubList }) => {
		const read = decisionSchemaBlockTextFor(wholeSetBlock.decisionBlockHash);
		if (read.error || read.frozenText === null) {
			return { error: read.error || refusalText(`layer '${layerKey}' version '${versionTag}' names decision schema block ${wholeSetBlock.decisionBlockHash}, which is not held`, "a layer version's blocks are copied with it") };
		}
		return derivedIndexesLib.derivedRowsForCuratedVersion({ decisionBlockHash: wholeSetBlock.decisionBlockHash, frozenText: read.frozenText, layerKey, versionTag, standardList, hubList });
	};
	// standardNameByStandardKeyFor — a relationship block's pair members named from derivedElementIndex (the base blocks it requires are
	// indexed first, in the same transaction or before it): what derivedRowsForSchemaBlockDeclaredCorrespondences matches each side by.
	// A member indexed under two names is refused; one indexed under none is left out, and the derivation refuses if an edge needs it
	const standardNameByStandardKeyFor = (schemaBlock) => {
		const listed = derivedIndexesLib.relationshipPairMemberListFor(schemaBlock);
		if (listed.error) {
			return listed;
		}
		const standardNameByStandardKey = {};
		const doubleNamed = listed.pairMemberList.map((oneMember) => {
			const nameList = database.prepare('SELECT DISTINCT standardName FROM derivedElementIndex WHERE standardKey = ? AND standardVersion = ?').all(oneMember.standardKey, oneMember.standardVersion).map((oneRow) => oneRow.standardName);
			if (nameList.length === 1) {
				standardNameByStandardKey[oneMember.standardKey] = nameList[0];
			}
			return nameList.length > 1 ? `pair member '${oneMember.standardKey}' ${oneMember.standardVersion} is indexed under ${nameList.length} standard names (${nameList.join(', ')})` : '';
		}).find((oneText) => oneText.length > 0);
		return doubleNamed ? { error: `uriContract REFUSED: schema block ${schemaBlock.refId}: ${doubleNamed} — standardNameByStandardKeyFor` } : { standardNameByStandardKey };
	};
	// DERIVED_SOURCE_BY_KIND — one row per kind of source: where its completeness row lives, how its rows recompute, how its stored rows read
	const DERIVED_SOURCE_BY_KIND = {
		schemaBlock: {
			completenessTableName: 'derivedIndexedSources',
			computedRowsFor: (oneSource) => {
				const read = schemaBlockFor(oneSource.sourceIdentity);
				if (read.error) {
					return read;
				}
				const derived = derivedIndexesLib.derivedRowsForSchemaBlock(read.schemaBlock);
				return derived.error ? derived : { rowListByTable: { derivedElementIndex: derived.elementRowList, derivedHubCards: derived.hubCardRowList, derivedAnswerEdges: derived.answerEdgeRowList } };
			},
			storedRowsFor: (oneSource, tableName) => database.prepare(`SELECT * FROM ${tableName} WHERE schemaBlockRefId = ?`).all(oneSource.sourceIdentity),
		},
		layerVersion: {
			completenessTableName: 'derivedIndexedSources',
			computedRowsFor: (oneSource) => {
				const derived = derivedIndexesLib.derivedRowsForLayerVersion({ layer: oneSource.layer, version: oneSource.version, blockTextFor: decisionSchemaBlockTextFor });
				return derived.error ? derived : { rowListByTable: { derivedLayerVersionCounts: derived.countRowList } };
			},
			storedRowsFor: (oneSource, tableName) => database.prepare(`SELECT * FROM ${tableName} WHERE layerKey = ? AND versionTag = ?`).all(oneSource.layer.layerKey, oneSource.version.administrationRecord.versionTag),
		},
		decisionBlock: {
			completenessTableName: 'derivedAssertionSources',
			computedRowsFor: (oneSource) => {
				const read = decisionSchemaBlockTextFor(oneSource.sourceIdentity);
				if (read.error) {
					return read;
				}
				const derived = derivedIndexesLib.derivedRowsForDecisionBlock({ decisionBlockHash: oneSource.sourceIdentity, frozenText: read.frozenText });
				return derived.error ? derived : { rowListByTable: { derivedAssertionBlocks: [derived.blockFormRow], derivedAssertions: derived.assertionRowList } };
			},
			storedRowsFor: (oneSource, tableName) => database.prepare(`SELECT * FROM ${tableName} WHERE decisionBlockHash = ?`).all(oneSource.sourceIdentity),
		},
		curatedVersion: {
			completenessTableName: 'derivedAssertionSources',
			computedRowsFor: (oneSource) => {
				const versionTag = oneSource.version.administrationRecord.versionTag;
				const versionRow = database.prepare('SELECT standardListJson, hubListJson FROM layerVersions WHERE layerKey = ? AND versionTag = ?').get(oneSource.layer.layerKey, versionTag);
				const derived = curatedVersionRowsFor({ layerKey: oneSource.layer.layerKey, versionTag, wholeSetBlock: oneSource.version.wholeSetBlock, standardList: JSON.parse(versionRow.standardListJson), hubList: JSON.parse(versionRow.hubListJson) });
				return derived.error ? derived : { rowListByTable: { derivedCuratedAssertionIds: derived.curatedAssertionIdRowList } };
			},
			storedRowsFor: (oneSource, tableName) => database.prepare(`SELECT * FROM ${tableName} WHERE layerKey = ? AND versionTag = ?`).all(oneSource.layer.layerKey, oneSource.version.administrationRecord.versionTag),
		},
		// ⟪F-8 R11-H4⟫ a decision block's abstention records: their own source kind, so a store indexed before them is FILLED, never changed
		decisionBlockAbstentions: {
			completenessTableName: 'derivedAbstentionSources',
			computedRowsFor: (oneSource) => {
				const read = decisionSchemaBlockTextFor(oneSource.sourceIdentity);
				if (read.error) {
					return read;
				}
				const derived = derivedIndexesLib.derivedRowsForDecisionBlockAbstentions({ decisionBlockHash: oneSource.sourceIdentity, frozenText: read.frozenText });
				return derived.error ? derived : { rowListByTable: { derivedAbstentionRecords: derived.abstentionRowList } };
			},
			storedRowsFor: (oneSource, tableName) => database.prepare(`SELECT * FROM ${tableName} WHERE decisionBlockHash = ?`).all(oneSource.sourceIdentity),
		},
		// ⟪hubGeneration phase 0⟫ a schema block's declared correspondences onto forged nodes: their own source kind, so a store indexed before them is FILLED, never changed
		schemaBlockDeclaredCorrespondences: {
			completenessTableName: 'derivedDeclaredCorrespondenceSources',
			computedRowsFor: (oneSource) => {
				const read = schemaBlockFor(oneSource.sourceIdentity);
				if (read.error) {
					return read;
				}
				const named = standardNameByStandardKeyFor(read.schemaBlock);
				if (named.error) {
					return named;
				}
				const derived = derivedIndexesLib.derivedRowsForSchemaBlockDeclaredCorrespondences(read.schemaBlock, { standardNameByStandardKey: named.standardNameByStandardKey });
				return derived.error ? derived : { rowListByTable: { derivedDeclaredCorrespondences: derived.declaredCorrespondenceRowList } };
			},
			storedRowsFor: (oneSource, tableName) => database.prepare(`SELECT * FROM ${tableName} WHERE schemaBlockRefId = ?`).all(oneSource.sourceIdentity),
		},
	};
	const derivedComparisonFor = () => {
		if (absentDerivedTablesFault()) {
			return { error: absentDerivedTablesFault() };
		}
		const listed = derivedSourceList();
		if (listed.error) {
			return { error: listed.error };
		}
		const absentSourceList = [];
		const differenceList = [];
		let verifiedSourceCount = 0;
		for (let sourceIndex = 0; sourceIndex < listed.sourceList.length; sourceIndex++) {
			const oneSource = listed.sourceList[sourceIndex];
			const sourceRule = DERIVED_SOURCE_BY_KIND[oneSource.sourceKind];
			const computed = sourceRule.computedRowsFor(oneSource);
			if (computed.error) {
				return { error: computed.error };
			}
			const indexedRow = database.prepare(`SELECT derivedRowCount FROM ${sourceRule.completenessTableName} WHERE sourceKind = ? AND sourceIdentity = ?`).get(oneSource.sourceKind, oneSource.sourceIdentity);
			const computedRowCount = Object.keys(computed.rowListByTable).reduce((soFar, tableName) => soFar + computed.rowListByTable[tableName].length, 0);
			if (indexedRow === undefined) {
				absentSourceList.push({ ...oneSource, rowListByTable: computed.rowListByTable, computedRowCount });
				continue;
			}
			const differingTable = Object.keys(computed.rowListByTable).find((tableName) => canonicalRowListText(tableName, sourceRule.storedRowsFor(oneSource, tableName)) !== canonicalRowListText(tableName, computed.rowListByTable[tableName]));
			if (differingTable !== undefined || indexedRow.derivedRowCount !== computedRowCount) {
				differenceList.push(`${oneSource.sourceKind} ${oneSource.sourceIdentity.replace('\u0000', '/')}: ${differingTable !== undefined ? `${differingTable} rows differ from a recomputation` : `derivedRowCount ${indexedRow.derivedRowCount}, recomputed ${computedRowCount}`}`);
			}
			verifiedSourceCount += 1;
		}
		return { verifiedSourceCount, absentSourceList, differenceList };
	};
	const verifyDerivedIndexes = () => {
		const compared = derivedComparisonFor();
		return compared.error ? compared : { verifiedSourceCount: compared.verifiedSourceCount, absentSourceCount: compared.absentSourceList.length, differenceList: compared.differenceList };
	};

	const coreReaderApi = { accessMode, registryShape, loadRegistry, verifyDerivedIndexes, decisionSchemaBlockTextFor, decisionSchemaBlockFor, decisionBlockFormFor, assertionRowFor, abstentionRowFor, curatedAssertionRowFor, elementAssertionRowListFor, schemaBlockFor, frozenVectorFor, agentRecordFor, publishedManifestFor, publishedManifestList, close: () => database.close() };
	const readerApi = { ...coreReaderApi, relations: uriContractRelationsFor({ database, uriContract: coreReaderApi }) };
	if (accessMode === 'read') {
		return { uriContract: readerApi };
	}

	// ----- WRITERS (publish, create)
	// insertIdentityRow({ tableName, row, identityWhereSql, identityValueList }) → { alreadyPresent } | { error }, inside a transaction
	const insertIdentityRow = ({ tableName, row, identityWhereSql, identityValueList }) => {
		const existingRow = database.prepare(`SELECT ${Object.keys(row).join(', ')} FROM ${tableName} WHERE ${identityWhereSql}`).get(...identityValueList);
		if (existingRow !== undefined) {
			return identityRowsEqual(existingRow, row) ? { alreadyPresent: true } : { error: refusalText(`${tableName} already holds ${identityValueList.join(' / ')} with different content`, 'a published identity row is written once and never changed') };
		}
		database.prepare(insertSqlFor(tableName, row)).run(row);
		return { alreadyPresent: false };
	};
	// runWriteTransaction(work) → work's { ... } | { error }: ONE explicit transaction (BEGIN IMMEDIATE ... COMMIT); a refusal from work,
	// or a library fault inside it, is answered by ROLLBACK (lib/store-fold's shape: explicit statements, no throw to roll back)
	const runWriteTransaction = (work) => {
		const begun = attemptSql(() => database.exec('BEGIN IMMEDIATE'));
		if (begun.error) {
			return { error: refusalText(`opening the write transaction: ${begun.error}`, 'uriContract writes are one transaction each') };
		}
		const worked = attemptSql(work);
		const outcome = worked.error ? { error: refusalText(`the write was rolled back: ${worked.error}`, 'uriContract writes are one transaction each') } : worked.result;
		const finished = attemptSql(() => database.exec(outcome.error ? 'ROLLBACK' : 'COMMIT'));
		if (finished.error) {
			return { error: refusalText(`${outcome.error ? 'rolling back' : 'committing'}: ${finished.error}${outcome.error ? ` (after: ${outcome.error})` : ''}`, 'uriContract writes are one transaction each') };
		}
		return outcome;
	};

	// ----- DERIVED ROWS, written inside the transaction that writes their source (derivedIndexes.js; README_AI "derived tables")
	const isIndexed = (sourceKind, sourceIdentity) => database.prepare('SELECT derivedRowCount FROM derivedIndexedSources WHERE sourceKind = ? AND sourceIdentity = ?').get(sourceKind, sourceIdentity) !== undefined;
	const insertDerivedRows = (tableName, rowList) => {
		if (rowList.length === 0) {
			return;
		}
		const statement = database.prepare(insertSqlFor(tableName, rowList[0]));
		rowList.forEach((oneRow) => statement.run(oneRow));
	};
	// ⟪hubGeneration phase 0⟫ a schema block's declared correspondences, their own completeness row; written with the block's other derived rows
	const writeDeclaredCorrespondenceRowsForSchemaBlock = (schemaBlock) => {
		if (database.prepare('SELECT derivedRowCount FROM derivedDeclaredCorrespondenceSources WHERE sourceKind = ? AND sourceIdentity = ?').get('schemaBlockDeclaredCorrespondences', schemaBlock.refId) !== undefined) {
			return { alreadyPresent: true };
		}
		const named = standardNameByStandardKeyFor(schemaBlock);
		if (named.error) {
			return named;
		}
		const derived = derivedIndexesLib.derivedRowsForSchemaBlockDeclaredCorrespondences(schemaBlock, { standardNameByStandardKey: named.standardNameByStandardKey });
		if (derived.error) {
			return derived;
		}
		insertDerivedRows('derivedDeclaredCorrespondences', derived.declaredCorrespondenceRowList);
		insertDerivedRows('derivedDeclaredCorrespondenceSources', [{ sourceKind: 'schemaBlockDeclaredCorrespondences', sourceIdentity: schemaBlock.refId, derivedRowCount: derived.declaredCorrespondenceRowList.length }]);
		return { alreadyPresent: false };
	};
	const writeDerivedRowsForSchemaBlock = (schemaBlock) => {
		if (isIndexed('schemaBlock', schemaBlock.refId)) {
			return { alreadyPresent: true };
		}
		const derived = derivedIndexesLib.derivedRowsForSchemaBlock(schemaBlock);
		if (derived.error) {
			return derived;
		}
		const declaredWritten = writeDeclaredCorrespondenceRowsForSchemaBlock(schemaBlock);
		if (declaredWritten.error) {
			return declaredWritten;
		}
		insertDerivedRows('derivedElementIndex', derived.elementRowList);
		insertDerivedRows('derivedHubCards', derived.hubCardRowList);
		insertDerivedRows('derivedAnswerEdges', derived.answerEdgeRowList);
		insertDerivedRows('derivedIndexedSources', [{ sourceKind: 'schemaBlock', sourceIdentity: schemaBlock.refId, derivedRowCount: derived.elementRowList.length + derived.hubCardRowList.length + derived.answerEdgeRowList.length }]);
		return { alreadyPresent: false };
	};
	const writeDerivedRowsForLayerVersion = ({ layer, version }) => {
		const sourceIdentity = `${layer.layerKey}\u0000${version.administrationRecord.versionTag}`;
		if (isIndexed('layerVersion', sourceIdentity)) {
			return { alreadyPresent: true };
		}
		const derived = derivedIndexesLib.derivedRowsForLayerVersion({ layer, version, blockTextFor: decisionSchemaBlockTextFor });
		if (derived.error) {
			return derived;
		}
		insertDerivedRows('derivedLayerVersionCounts', derived.countRowList);
		insertDerivedRows('derivedIndexedSources', [{ sourceKind: 'layerVersion', sourceIdentity, derivedRowCount: derived.countRowList.length }]);
		return { alreadyPresent: false };
	};

	const isIndexedAssertionSource = (sourceKind, sourceIdentity) => database.prepare('SELECT derivedRowCount FROM derivedAssertionSources WHERE sourceKind = ? AND sourceIdentity = ?').get(sourceKind, sourceIdentity) !== undefined;
	const writeDerivedRowsForDecisionBlock = ({ decisionBlockHash, frozenText }) => {
		const derived = derivedIndexesLib.derivedRowsForDecisionBlockAndAbstentions({ decisionBlockHash, frozenText });
		if (derived.error) {
			return derived;
		}
		insertDerivedRows('derivedAssertionBlocks', [derived.blockFormRow]);
		insertDerivedRows('derivedAssertions', derived.assertionRowList);
		insertDerivedRows('derivedAssertionSources', [{ sourceKind: 'decisionBlock', sourceIdentity: decisionBlockHash, derivedRowCount: 1 + derived.assertionRowList.length }]);
		// ⟪F-8 R11-H4⟫ its abstention records, after the assertion rows they point at
		insertDerivedRows('derivedAbstentionRecords', derived.abstentionRowList);
		insertDerivedRows('derivedAbstentionSources', [{ sourceKind: 'decisionBlockAbstentions', sourceIdentity: decisionBlockHash, derivedRowCount: derived.abstentionRowList.length }]);
		return { alreadyPresent: false };
	};
	const writeDerivedRowsForCuratedVersion = ({ layer, version }) => {
		const versionTag = version.administrationRecord.versionTag;
		const sourceIdentity = `${layer.layerKey}\u0000${versionTag}`;
		if (!isCuratedVersion(version) || isIndexedAssertionSource('curatedVersion', sourceIdentity)) {
			return { alreadyPresent: true };
		}
		const derived = curatedVersionRowsFor({ layerKey: layer.layerKey, versionTag, wholeSetBlock: version.wholeSetBlock, standardList: layer.standardList, hubList: layer.hubList });
		if (derived.error) {
			return derived;
		}
		insertDerivedRows('derivedCuratedAssertionIds', derived.curatedAssertionIdRowList);
		insertDerivedRows('derivedAssertionSources', [{ sourceKind: 'curatedVersion', sourceIdentity, derivedRowCount: derived.curatedAssertionIdRowList.length }]);
		return { alreadyPresent: false };
	};

	const agentRefusalFor = (agent) => {
		const label = `agent ${JSON.stringify(agent && agent.agentIri)}`;
		const kindFieldList = isPlainObject(agent) ? URI_CONTRACT_RULES.agentFieldListByKind[agent.agentKind] : undefined;
		if (!Array.isArray(kindFieldList)) {
			return `${label} has agentKind ${JSON.stringify(agent && agent.agentKind)}, which is not one of ${Object.keys(URI_CONTRACT_RULES.agentFieldListByKind).filter((kindName) => kindName !== 'about').join(', ')}`;
		}
		const fieldFault = closedFieldRefusal({ candidate: agent, fieldList: kindFieldList, label: `${label} (a ${agent.agentKind})` });
		if (fieldFault) {
			return fieldFault;
		}
		const aliasFault = agent.aliasIriList !== undefined && (!Array.isArray(agent.aliasIriList) || !agent.aliasIriList.every(isNonEmptyString));
		const emailField = agent.agentKind === 'person' ? ['displayName', 'description', 'note'].find((fieldName) => typeof agent[fieldName] === 'string' && new RegExp(URI_CONTRACT_RULES.personTextRefusalPattern).test(agent[fieldName])) : undefined;
		return aliasFault ? `${label}: aliasIriList is a list of IRIs` : emailField !== undefined ? `${label}: a person's ${emailField} carries an e-mail address; persons are pseudonymous (a role and aliases, never a name or an e-mail)` : '';
	};
	const appendAgent = (agent) => {
		const fieldFault = agentRefusalFor(agent);
		if (fieldFault) {
			return { error: refusalText(fieldFault, 'appendAgent') };
		}
		const { agentRegistry, layerRegistry } = registryShape();
		const alreadyListed = agentRegistry.agentList.some((oneAgent) => oneAgent.agentIri === agent.agentIri);
		const checked = layerRegistryLib.registryFor({ layerRegistry, agentRegistry: { agentList: alreadyListed ? agentRegistry.agentList : agentRegistry.agentList.concat([agent]) } });
		if (checked.error) {
			return { error: checked.error };
		}
		return runWriteTransaction(() => insertIdentityRow({ tableName: 'agents', row: agentRowFor(agent), identityWhereSql: 'agentIri = ?', identityValueList: [agent.agentIri] }));
	};

	// appendDecisionSchemaBlockRow — inside a transaction; the hash is COMPUTED here, never taken on trust
	const appendDecisionSchemaBlockRow = ({ pairKey, producerKind, frozenText }) => {
		if (!isNonEmptyString(pairKey) || !isNonEmptyString(frozenText) || DECISION_BLOCK_PRODUCER_KIND_LIST.indexOf(producerKind) === -1) {
			return { error: refusalText(`a decision schema block needs a pairKey, its frozenText and a producerKind in ${DECISION_BLOCK_PRODUCER_KIND_LIST.join(', ')} (got ${JSON.stringify(pairKey)}, ${JSON.stringify(producerKind)})`, 'appendLayerVersion decisionSchemaBlockList') };
		}
		// THE BYTES ARE THE IDENTITY, the pairKey is not: one frozen text can be a version's whole set AND its only pair block (a
		// single-pair curated set splits into a block byte-identical to the set), so a held hash is alreadyPresent whatever pairKey it
		// was first written under. The row keeps that FIRST pairKey; a version's own memberListJson names the pairKeys it uses.
		// (lib/decision-store keys the same way: decisionBlockHash UNIQUE, an identical re-save a no-op.)
		const decisionSchemaBlockHash = sha256Hex(frozenText);
		if (database.prepare('SELECT decisionSchemaBlockHash FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?').get(decisionSchemaBlockHash) !== undefined) {
			return { alreadyPresent: true };
		}
		database.prepare(insertSqlFor('decisionSchemaBlocks', { decisionSchemaBlockHash, pairKey, producerKind, frozenText })).run({ decisionSchemaBlockHash, pairKey, producerKind, frozenText });
		// its assertion rows go in with it, in this same transaction: every caller's refusal rolls both back
		return writeDerivedRowsForDecisionBlock({ decisionBlockHash: decisionSchemaBlockHash, frozenText });
	};

	// appendLayerVersion — the version, its decision schema blocks and its publication-status row, in ONE transaction. The layer
	// is the registry's layer entry (its versionList and statusChangeList are not read: the tables are the record of those).
	const appendLayerVersion = ({ layer, version, decisionSchemaBlockList } = {}) => {
		const layerFault = closedFieldRefusal({ candidate: layer, fieldList: URI_CONTRACT_RULES.layerFieldList, label: 'the layer' }) || closedFieldRefusal({ candidate: version, fieldList: URI_CONTRACT_RULES.versionFieldList, label: `layer ${JSON.stringify(layer && layer.layerKey)}'s version` });
		if (layerFault) {
			return { error: refusalText(layerFault, 'appendLayerVersion') };
		}
		if (!Array.isArray(decisionSchemaBlockList)) {
			return { error: refusalText('decisionSchemaBlockList is required (an empty list is stated, never assumed)', 'appendLayerVersion({ layer, version, decisionSchemaBlockList })') };
		}
		const { layerRegistry, agentRegistry } = registryShape();
		const storedLayer = layerRegistry.layerList.find((oneLayer) => oneLayer.layerKey === layer.layerKey);
		const versionTag = isPlainObject(version.administrationRecord) ? version.administrationRecord.versionTag : undefined;
		const storedVersion = storedLayer === undefined ? undefined : storedLayer.versionList.find((oneVersion) => oneVersion.administrationRecord.versionTag === versionTag);
		const candidateLayer = { ...layer, versionList: (storedLayer === undefined ? [] : storedLayer.versionList).concat(storedVersion === undefined ? [version] : []), statusChangeList: storedLayer === undefined ? [] : storedLayer.statusChangeList };
		const candidateRegistry = { ...layerRegistry, layerList: storedLayer === undefined ? layerRegistry.layerList.concat([candidateLayer]) : layerRegistry.layerList.map((oneLayer) => (oneLayer.layerKey === layer.layerKey ? candidateLayer : oneLayer)) };
		const checked = layerRegistryLib.registryFor({ layerRegistry: candidateRegistry, agentRegistry });
		if (checked.error) {
			return { error: checked.error };
		}
		const offeredHashSet = new Set(decisionSchemaBlockList.map((oneBlock) => (isNonEmptyString(oneBlock.frozenText) ? sha256Hex(oneBlock.frozenText) : '')));
		const neededHashList = version.memberBlockList.map((oneMember) => oneMember.decisionBlockHash).concat(version.wholeSetBlock === undefined ? [] : [version.wholeSetBlock.decisionBlockHash]);
		const unheldHash = neededHashList.find((oneHash) => !offeredHashSet.has(oneHash) && decisionSchemaBlockTextFor(oneHash).frozenText === null);
		if (unheldHash !== undefined) {
			return { error: refusalText(`layer '${layer.layerKey}' version '${versionTag}' names decision schema block ${unheldHash}, which is neither offered nor held`, 'every block a published layer version is made of is copied into uriContract with it (PROPOSAL section 3: "all of")') };
		}
		return runWriteTransaction(() => {
			const blockOutcome = decisionSchemaBlockList.map(appendDecisionSchemaBlockRow).find((oneOutcome) => oneOutcome.error);
			if (blockOutcome !== undefined) {
				return blockOutcome;
			}
			const versionOutcome = insertIdentityRow({ tableName: 'layerVersions', row: layerVersionRowFor({ layer, version }), identityWhereSql: 'layerKey = ? AND versionTag = ?', identityValueList: [layer.layerKey, versionTag] });
			if (versionOutcome.error || versionOutcome.alreadyPresent) {
				return versionOutcome;
			}
			database.prepare(insertSqlFor('layerStatusChanges', publicationStatusRowFor({ layer, version }))).run(publicationStatusRowFor({ layer, version }));
			const derivedOutcome = writeDerivedRowsForLayerVersion({ layer, version });
			if (derivedOutcome.error) {
				return derivedOutcome;
			}
			const curatedOutcome = writeDerivedRowsForCuratedVersion({ layer, version });
			return curatedOutcome.error ? curatedOutcome : { alreadyPresent: false };
		});
	};

	const appendLayerStatusChange = ({ layerKey, statusChange } = {}) => {
		const fieldFault = closedFieldRefusal({ candidate: statusChange, fieldList: URI_CONTRACT_RULES.statusChangeFieldList, label: `layer ${JSON.stringify(layerKey)}'s status change` });
		if (fieldFault) {
			return { error: refusalText(fieldFault, 'appendLayerStatusChange') };
		}
		const loaded = loadRegistry();
		if (loaded.error) {
			return loaded;
		}
		const appended = loaded.registry.withAppendedStatusChange({ layerKey, statusChange });
		if (appended.error) {
			return appended;
		}
		return runWriteTransaction(() => {
			const statusRow = appendedStatusRowFor({ layerKey, statusChange });
			return { rowId: Number(database.prepare(insertSqlFor('layerStatusChanges', statusRow)).run(statusRow).lastInsertRowid) };
		});
	};

	// appendManifestStatusChange — a published manifest's later status (an endorsement, a supersession) as ONE new history row; the
	// row publishManifest wrote is never touched, and the effective status is the latest row. The registration authority is
	// uriContractRules.json's, as at publish. Restating the effective status is refused: a history row records a change.
	const appendManifestStatusChange = ({ manifestRefId, registrationStatus, changedAt, changedBy, note } = {}) => {
		if (LAYER_REGISTRY_SCHEMA.registrationStatusList.indexOf(registrationStatus) === -1) {
			return { error: refusalText(`registrationStatus ${JSON.stringify(registrationStatus)} is not an ISO/IEC 11179-6 lifecycle status (${LAYER_REGISTRY_SCHEMA.registrationStatusList.join(', ')})`, 'appendManifestStatusChange names the status; there is no default') };
		}
		if (!isNonEmptyString(changedBy)) {
			return { error: refusalText(`changedBy ${JSON.stringify(changedBy)}: the agent who changes the status is required`, 'appendManifestStatusChange({ manifestRefId, registrationStatus, changedAt, changedBy, note }); nothing here is defaulted') };
		}
		if (!new RegExp(LAYER_REGISTRY_SCHEMA.publishedAtPattern).test(String(changedAt))) {
			return { error: refusalText(`changedAt ${JSON.stringify(changedAt)} must be an ISO UTC time`, 'appendManifestStatusChange; the time of the change is stated, never assumed') };
		}
		if (!(note === undefined || isNonEmptyString(note))) {
			return { error: refusalText(`note ${JSON.stringify(note)} must be absent or a non-empty text`, 'appendManifestStatusChange') };
		}
		const agentIriSet = new Set(registryShape().agentRegistry.agentList.map((oneAgent) => oneAgent.agentIri));
		if (!agentIriSet.has(changedBy)) {
			return { error: refusalText(`agent ${JSON.stringify(changedBy)} is not in uriContract's agents`, 'an agent is appended before it changes a status') };
		}
		const manifestRow = isNonEmptyString(manifestRefId) ? database.prepare('SELECT manifestRefId FROM publishedManifests WHERE manifestRefId = ?').get(manifestRefId) : undefined;
		if (manifestRow === undefined) {
			return { error: refusalText(`manifest ${manifestRefId} is not published`, 'a status is appended only to a manifest -publishManifest wrote') };
		}
		const latestStatusRow = database.prepare('SELECT registrationStatus FROM manifestStatusChanges WHERE manifestRefId = ? ORDER BY rowId DESC LIMIT 1').get(manifestRefId);
		if (latestStatusRow.registrationStatus === registrationStatus) {
			return { error: refusalText(`'${registrationStatus}' is already the effective status of manifest ${manifestRefId}`, 'a history row records a CHANGE of status') };
		}
		return runWriteTransaction(() => {
			const statusRow = { manifestRefId, registrationStatus, registrationAuthority: URI_CONTRACT_RULES.registrationAuthorityIri, changedAt, changedByAgentIri: changedBy, note: note === undefined ? null : note };
			return { rowId: Number(database.prepare(insertSqlFor('manifestStatusChanges', statusRow)).run(statusRow).lastInsertRowid) };
		});
	};

	// publishManifest — the identity row, its members in order, every member schema block (the closure: a member's requires
	// must be members too), and the first status row, in ONE transaction. Re-publishing the same manifest under the same label
	// answers alreadyPresent and writes nothing; a second label for one manifest, or one label for two, is refused.
	const publishManifest = ({ manifestRefId, publicLabel, memberList, frozenVectorList, decisionSchemaBlockList, manifestRecord, ancestorRecordList, defaultLayerByHub, basedOnManifestRefId, recordedNodeCount, recordedEdgeCount, publishedAt, publishedByAgentIri, registrationStatus, registrationAuthority, note } = {}) => {
		if (!isNonEmptyString(publicLabel) || !new RegExp(URI_CONTRACT_RULES.publicLabelPattern).test(publicLabel) || URI_CONTRACT_RULES.reservedPublicLabelList.indexOf(publicLabel) !== -1) {
			return { error: refusalText(`publicLabel ${JSON.stringify(publicLabel)} must match ${URI_CONTRACT_RULES.publicLabelPattern} and is never a reserved word (${URI_CONTRACT_RULES.reservedPublicLabelList.join(', ')})`, 'uriContractRules.json; the label is TQ\'s to choose') };
		}
		if (LAYER_REGISTRY_SCHEMA.registrationStatusList.indexOf(registrationStatus) === -1) {
			return { error: refusalText(`registrationStatus ${JSON.stringify(registrationStatus)} is not an ISO/IEC 11179-6 lifecycle status (${LAYER_REGISTRY_SCHEMA.registrationStatusList.join(', ')})`, 'publishManifest names the status it is published with; there is no default') };
		}
		if (!Array.isArray(memberList) || memberList.length === 0 || !(defaultLayerByHub === null || isPlainObject(defaultLayerByHub)) || !Number.isInteger(recordedNodeCount) || !Number.isInteger(recordedEdgeCount) || !new RegExp(LAYER_REGISTRY_SCHEMA.publishedAtPattern).test(String(publishedAt))) {
			return { error: refusalText('memberList (non-empty), defaultLayerByHub (null, or an object naming the producer that answers a conflicted pair), whole-number recordedNodeCount and recordedEdgeCount, and an ISO UTC publishedAt are required', 'publishManifest({ ... }); nothing here is defaulted') };
		}
		// the store metadata the graph's recipe subgraph is generated from (manifest-recipe-finisher): this manifest's row and its
		// basedOn ancestors' rows, copied as the support store holds them
		const recordFault = [['manifestRecord', manifestRecord]].concat((Array.isArray(ancestorRecordList) ? ancestorRecordList : [null]).map((oneRecord) => ['an ancestor record', oneRecord])).find(([, oneRecord]) => !isPlainObject(oneRecord) || unknownFieldOf(oneRecord, URI_CONTRACT_RULES.manifestRecordFieldList) !== undefined);
		if (recordFault !== undefined) {
			return { error: refusalText(`${recordFault[0]} must be an object carrying only ${URI_CONTRACT_RULES.manifestRecordFieldList.join(', ')} (and ancestorRecordList a list)`, 'publishManifest copies the manifest metadata the recipe subgraph is generated from') };
		}
		const agentIriSet = new Set(registryShape().agentRegistry.agentList.map((oneAgent) => oneAgent.agentIri));
		const unknownAgent = [publishedByAgentIri, registrationAuthority].find((agentIri) => !agentIriSet.has(agentIri));
		if (unknownAgent !== undefined) {
			return { error: refusalText(`agent ${JSON.stringify(unknownAgent)} is not in uriContract's agents`, 'an agent is appended before it publishes') };
		}
		const recomputedRefId = contentAddress.manifestKeyForMembership(memberList.map((oneMember) => ({ blockId: oneMember.schemaBlock.refId, position: oneMember.position })));
		if (recomputedRefId !== manifestRefId) {
			return { error: refusalText(`manifest ${manifestRefId}: its members hash to ${recomputedRefId}`, 'lib/content-address manifestKeyForMembership is the manifest\'s identity') };
		}
		const memberRefIdSet = new Set(memberList.map((oneMember) => oneMember.schemaBlock.refId));
		const blockFault = memberList
			.map(({ schemaBlock }) => {
				if (!isPlainObject(schemaBlock) || !isNonEmptyString(schemaBlock.text) || sha256Hex(schemaBlock.text) !== schemaBlock.refId) {
					return `member ${schemaBlock && schemaBlock.refId}: its text does not hash to its refId`;
				}
				if (SCHEMA_BLOCK_KINDS.indexOf(schemaBlock.kind) === -1 || !(schemaBlock.requires === null || Array.isArray(schemaBlock.requires))) {
					return `member ${schemaBlock.refId}: kind ${JSON.stringify(schemaBlock.kind)} is not a schema block kind (${SCHEMA_BLOCK_KINDS.join(', ')}) or requires is neither null nor a list`;
				}
				// requires null: the block names no requirement (the support store's own reading, standards-database getBlock)
				const requiredRefIdList = schemaBlock.requires === null ? [] : schemaBlock.requires;
				const outsideRequirement = requiredRefIdList.find((requiredRefId) => !memberRefIdSet.has(requiredRefId));
				return outsideRequirement === undefined ? '' : `member ${schemaBlock.refId} requires ${outsideRequirement}, which the manifest does not list (the closure must be published whole)`;
			})
			.find((oneFault) => oneFault !== '');
		if (blockFault !== undefined) {
			return { error: refusalText(blockFault, 'publishManifest memberList') };
		}
		// the frozen vectors: EXACTLY the set the members reference (none missing, none extra), each verified before it is written
		if (!Array.isArray(frozenVectorList)) {
			return { error: refusalText('frozenVectorList is required (an empty list is stated, never assumed)', 'publishManifest copies every vector its members reference by embeddingRef') };
		}
		const referencedVectorIdSet = new Set(memberList.reduce((soFar, { schemaBlock }) => soFar.concat(embeddingRefListOf(schemaBlock.text)), []));
		const offeredVectorIdSet = new Set(frozenVectorList.map((oneVector) => oneVector.vectorId));
		const absentVectorId = [...referencedVectorIdSet].find((vectorId) => !offeredVectorIdSet.has(vectorId));
		const extraVectorId = [...offeredVectorIdSet].find((vectorId) => !referencedVectorIdSet.has(vectorId));
		if (absentVectorId !== undefined || extraVectorId !== undefined || offeredVectorIdSet.size !== frozenVectorList.length) {
			return { error: refusalText(absentVectorId !== undefined ? `a member references vector ${absentVectorId}, which frozenVectorList does not carry (${referencedVectorIdSet.size} referenced, ${offeredVectorIdSet.size} offered)` : extraVectorId !== undefined ? `frozenVectorList carries vector ${extraVectorId}, which no member references` : 'frozenVectorList names one vectorId twice', 'uriContract holds all and ONLY the vectors its published blocks reference') };
		}
		const badVector = frozenVectorList.map((oneVector) => ({ vectorId: oneVector.vectorId, fault: frozenVectorRefusal(oneVector) })).find((oneCheck) => oneCheck.fault !== '');
		if (badVector !== undefined) {
			return { error: refusalText(`frozen vector ${badVector.vectorId}: ${badVector.fault}`, 'a vector is verified before it is written, as on every read') };
		}
		// the decision schema blocks the members' edges cite (an assertion URI on a published edge resolves through its block): each
		// either already held (a published layer version's) or offered here; nothing offered that no edge cites
		if (!Array.isArray(decisionSchemaBlockList)) {
			return { error: refusalText('decisionSchemaBlockList is required (an empty list is stated, never assumed)', 'publishManifest copies every decision schema block its members\' edges cite') };
		}
		const citedHashSet = new Set(memberList.reduce((soFar, { schemaBlock }) => soFar.concat(decisionBlockHashListOf(schemaBlock.text)), []));
		const offeredBlockHashSet = new Set(decisionSchemaBlockList.map((oneBlock) => (isNonEmptyString(oneBlock.frozenText) ? sha256Hex(oneBlock.frozenText) : '')));
		const uncitedHash = [...offeredBlockHashSet].find((oneHash) => !citedHashSet.has(oneHash));
		const unheldCitedHash = [...citedHashSet].find((oneHash) => !offeredBlockHashSet.has(oneHash) && decisionSchemaBlockTextFor(oneHash).frozenText === null);
		if (uncitedHash !== undefined || unheldCitedHash !== undefined) {
			return { error: refusalText(unheldCitedHash !== undefined ? `a member edge cites decision schema block ${unheldCitedHash}, which is neither held nor offered` : `decisionSchemaBlockList offers ${uncitedHash}, which no member edge cites`, 'uriContract holds all and ONLY the decision schema blocks its published URIs resolve through') };
		}
		const uriMint = edcUri.mint({ kind: 'manifest', publicLabel });
		const uriByContentMint = edcUri.mint({ kind: 'manifestByContent', manifestRefId });
		if (uriMint.error || uriByContentMint.error) {
			return { error: uriMint.error || uriByContentMint.error };
		}
		const manifestRow = { manifestRefId, publicLabel, uri: uriMint.uri, uriByContent: uriByContentMint.uri, defaultLayerByHubJson: defaultLayerByHub === null ? null : JSON.stringify(defaultLayerByHub), basedOnManifestRefId: isNonEmptyString(basedOnManifestRefId) ? basedOnManifestRefId : null, recordedNodeCount, recordedEdgeCount, manifestRecordJson: JSON.stringify(manifestRecord), ancestorRecordListJson: JSON.stringify(ancestorRecordList), publishedAt, publishedByAgentIri };
		const existingRow = database.prepare('SELECT * FROM publishedManifests WHERE manifestRefId = ? OR publicLabel = ?').get(manifestRefId, publicLabel);
		if (existingRow !== undefined) {
			const sameIdentity = existingRow.manifestRefId === manifestRefId && existingRow.publicLabel === publicLabel;
			return sameIdentity ? { alreadyPresent: true } : { error: refusalText(`label '${publicLabel}' or manifest ${manifestRefId} is already published (as '${existingRow.publicLabel}' / ${existingRow.manifestRefId})`, 'a label is never reassigned and a manifest is published once') };
		}
		return runWriteTransaction(() => {
			const blockOutcome = memberList
				.map(({ schemaBlock }) => insertIdentityRow({ tableName: 'schemaBlocks', row: { refId: schemaBlock.refId, kind: schemaBlock.kind, subject: schemaBlock.subject === undefined ? null : schemaBlock.subject, version: schemaBlock.version === undefined ? null : schemaBlock.version, requiresJson: schemaBlock.requires === null ? null : JSON.stringify(schemaBlock.requires), text: schemaBlock.text, producedBy: schemaBlock.producedBy === undefined ? null : schemaBlock.producedBy }, identityWhereSql: 'refId = ?', identityValueList: [schemaBlock.refId] }))
				.find((oneOutcome) => oneOutcome.error);
			if (blockOutcome !== undefined) {
				return blockOutcome;
			}
			const decisionOutcome = decisionSchemaBlockList.map(appendDecisionSchemaBlockRow).find((oneOutcome) => oneOutcome.error);
			if (decisionOutcome !== undefined) {
				return decisionOutcome;
			}
			const derivedOutcome = memberList.map(({ schemaBlock }) => writeDerivedRowsForSchemaBlock(schemaBlock)).find((oneOutcome) => oneOutcome.error);
			if (derivedOutcome !== undefined) {
				return derivedOutcome;
			}
			const vectorOutcome = frozenVectorList
				.map((oneVector) => insertIdentityRow({ tableName: 'frozenVectors', row: { vectorId: oneVector.vectorId, modelVersion: oneVector.modelVersion, dims: Number(oneVector.dims), dtype: oneVector.dtype, inputText: oneVector.inputText, vector: oneVector.vector, vectorHash: oneVector.vectorHash }, identityWhereSql: 'vectorId = ?', identityValueList: [oneVector.vectorId] }))
				.find((oneOutcome) => oneOutcome.error);
			if (vectorOutcome !== undefined) {
				return vectorOutcome;
			}
			database.prepare(insertSqlFor('publishedManifests', manifestRow)).run(manifestRow);
			memberList.forEach((oneMember) => {
				const memberRow = { manifestRefId, position: oneMember.position, schemaBlockRefId: oneMember.schemaBlock.refId, memberDescription: isNonEmptyString(oneMember.memberDescription) ? oneMember.memberDescription : null, producedByRecipeName: isNonEmptyString(oneMember.producedByRecipeName) ? oneMember.producedByRecipeName : null };
				database.prepare(insertSqlFor('publishedManifestMembers', memberRow)).run(memberRow);
			});
			const statusRow = { manifestRefId, registrationStatus, registrationAuthority, changedAt: publishedAt, changedByAgentIri: publishedByAgentIri, note: isNonEmptyString(note) ? note : null };
			database.prepare(insertSqlFor('manifestStatusChanges', statusRow)).run(statusRow);
			return { alreadyPresent: false, uri: uriMint.uri, uriByContent: uriByContentMint.uri };
		});
	};

	// fillAbsentDerivedIndexes — -rebuildUriContractIndexes: verify every source, REFUSE on any difference, then write the derived rows of
	// the sources never indexed (in one transaction). It changes and removes nothing.
	const fillAbsentDerivedIndexes = () => {
		const compared = derivedComparisonFor();
		if (compared.error) {
			return compared;
		}
		if (compared.differenceList.length) {
			return { error: refusalText(`${compared.differenceList.length} derived row set(s) differ from a recomputation of their write-once source: ${compared.differenceList.slice(0, 5).join('; ')}`, 'a derived row that is not what its source yields is a defect to report; this file is never repaired') };
		}
		const filled = runWriteTransaction(() => {
			compared.absentSourceList.forEach((oneSource) => {
				Object.keys(oneSource.rowListByTable).forEach((tableName) => insertDerivedRows(tableName, oneSource.rowListByTable[tableName]));
				insertDerivedRows(DERIVED_SOURCE_BY_KIND[oneSource.sourceKind].completenessTableName, [{ sourceKind: oneSource.sourceKind, sourceIdentity: oneSource.sourceIdentity, derivedRowCount: oneSource.computedRowCount }]);
			});
			return { filledSourceCount: compared.absentSourceList.length };
		});
		return filled.error ? filled : { verifiedSourceCount: compared.verifiedSourceCount, filledSourceCount: filled.filledSourceCount, differenceList: [] };
	};

	return { uriContract: { ...readerApi, writerActionName, appendAgent, appendLayerVersion, appendLayerStatusChange, appendManifestStatusChange, publishManifest, fillAbsentDerivedIndexes } };
};

// openUriContractFile — the ONE place a uriContract file is opened. The path is REQUIRED (no default); 'read' and 'publish'
// require the file to exist (never a cold store), 'create' requires it to be absent (never written over).
const openUriContractFile = ({ uriContractFilePath, accessMode, writerActionName } = {}) => {
	const accessRule = URI_CONTRACT_RULES.accessModeByName[accessMode];
	if (!isNonEmptyString(uriContractFilePath) || accessRule === undefined) {
		return { error: refusalText(`uriContractFilePath and an accessMode (${Object.keys(URI_CONTRACT_RULES.accessModeByName).join(', ')}) are required (got ${JSON.stringify(uriContractFilePath)}, ${JSON.stringify(accessMode)})`, 'there is no default uriContract') };
	}
	const fileExists = fs.existsSync(uriContractFilePath);
	if (accessRule.fileMustExist && !fileExists) {
		return { error: refusalText(`uriContract ${uriContractFilePath} does not exist`, 'a uriContract is created only by -seedUriContractFromRegistryJson; it is never created by a read or a publish') };
	}
	if (accessRule.fileMustBeAbsent && fileExists) {
		return { error: refusalText(`uriContract ${uriContractFilePath} already exists`, 'a uriContract is created once and never written over') };
	}
	const Database = require(path.join(__dirname, '..', '..', 'node_modules', 'better-sqlite3'));
	const opened = attemptSql(() => new Database(uriContractFilePath, { readonly: accessRule.readonly, fileMustExist: accessRule.fileMustExist }));
	if (opened.error) {
		return { error: refusalText(`opening ${uriContractFilePath}: ${opened.error}`, 'openUriContractFile') };
	}
	const built = uriContractFor({ database: opened.result, accessMode, writerActionName });
	if (built.error) {
		opened.result.close();
	}
	return built;
};

// uriContractReaderFor — THE uriContractReader lane A's stubResolver kind cases are injected with, VERBATIM as declared in
// lib/edc-uri/stubResolver.js on ml/m31a-respell (AMBER_JOURNEY relay 2026-10-26). Callback style; null = not published; err =
// reader failure (a hash that fails verify-on-read is an err); nothing else is exposed.
//   schemaBlockFor(schemaBlockRefId, cb(err, { schemaBlockRefId, blockKind, subject, version, text } | null))
//   decisionSchemaBlockFor(decisionBlockHash, cb(err, { decisionBlockHash, pairKey, frozenText } | null))
//   publishedManifestFor({ publicLabel } | { manifestRefId }, cb(err, { manifestRefId, publicLabel, publishedAt, memberList: [{ schemaBlockRefId,
//       position }], defaultLayerByHub: null | { <hubSegment>: { decisionBlockHashList } }, latestStatus: { registrationStatus, changedAt } } | null))
//   agentRecordFor(agentIri, cb(err, { profile, layersAuthored, scores, firstContributionAt, lastContributionAt } | null))
const uriContractReaderFor = ({ uriContractFilePath } = {}) => {
	const opened = openUriContractFile({ uriContractFilePath, accessMode: 'read' });
	if (opened.error) {
		return opened;
	}
	const { uriContract } = opened;
	const answerWith = (read, shapeFor, callback) => (read.error ? callback(read.error) : callback('', shapeFor(read)));
	const uriContractReader = {
		schemaBlockFor: (schemaBlockRefId, callback) => answerWith(uriContract.schemaBlockFor(schemaBlockRefId), ({ schemaBlock }) => (schemaBlock === null ? null : { schemaBlockRefId: schemaBlock.refId, blockKind: schemaBlock.kind, subject: schemaBlock.subject, version: schemaBlock.version, text: schemaBlock.text }), callback),
		decisionBlockFormFor: (decisionBlockHash, callback) => answerWith(uriContract.decisionBlockFormFor(decisionBlockHash), ({ blockForm }) => blockForm, callback),
		assertionRowFor: (assertionSelector, callback) => answerWith(uriContract.assertionRowFor(assertionSelector), ({ assertionRow }) => assertionRow, callback),
		abstentionRowFor: (assertionSelector, callback) => answerWith(uriContract.abstentionRowFor(assertionSelector), ({ abstentionRow }) => abstentionRow, callback),
		decisionBlockPublicationFor: (decisionBlockHash, callback) => answerWith(uriContract.relations.decisionBlockPublicationFor(decisionBlockHash), ({ answer }) => answer, callback),
		curatedAssertionRowFor: (assertionSelector, callback) => answerWith(uriContract.curatedAssertionRowFor(assertionSelector), ({ assertionRow }) => assertionRow, callback),
		elementAssertionRowListFor: (elementSelector, callback) => answerWith(uriContract.elementAssertionRowListFor(elementSelector), ({ assertionRowList }) => assertionRowList, callback),
		decisionSchemaBlockFor: (decisionBlockHash, callback) => answerWith(uriContract.decisionSchemaBlockFor(decisionBlockHash), ({ decisionSchemaBlock }) => (decisionSchemaBlock === null ? null : { decisionBlockHash: decisionSchemaBlock.decisionSchemaBlockHash, pairKey: decisionSchemaBlock.pairKey, frozenText: decisionSchemaBlock.frozenText }), callback),
		publishedManifestFor: (manifestSelector, callback) =>
			answerWith(
				uriContract.publishedManifestFor(manifestSelector),
				({ publishedManifest }) => {
					if (publishedManifest === null) {
						return null;
					}
					const latestStatusRow = publishedManifest.statusChangeList[publishedManifest.statusChangeList.length - 1];
					return { manifestRefId: publishedManifest.manifestRefId, publicLabel: publishedManifest.publicLabel, publishedAt: publishedManifest.publishedAt, memberList: publishedManifest.memberList.map((oneMember) => ({ schemaBlockRefId: oneMember.schemaBlockRefId, position: oneMember.position })), defaultLayerByHub: publishedManifest.defaultLayerByHub, latestStatus: { registrationStatus: latestStatusRow.registrationStatus, changedAt: latestStatusRow.changedAt } };
				},
				callback,
			),
		agentRecordFor: (agentIri, callback) => answerWith(uriContract.agentRecordFor(agentIri), ({ agentRecord }) => agentRecord, callback),
		// the COMPUTED RELATIONS (uriContractRelations.js), lane A's shapes, VERBATIM
		elementRecordFor: (elementSelector, callback) => answerWith(uriContract.relations.elementRecordFor(elementSelector), ({ answer }) => answer, callback),
		publishedLayerVersionListForStandard: (standardSelector, callback) => answerWith(uriContract.relations.publishedLayerVersionListForStandard(standardSelector), ({ answer }) => answer, callback),
		mappingsToMeaningFor: (meaningIri, callback) => answerWith(uriContract.relations.mappingsToMeaningFor(meaningIri), ({ answer }) => answer, callback),
		meaningCardFor: (meaningIri, callback) => answerWith(uriContract.relations.meaningCardFor(meaningIri), ({ answer }) => answer, callback),
		mappedElementPageFor: (meaningIri, pageSpec, callback) => answerWith(uriContract.relations.mappedElementPageFor(meaningIri, pageSpec), ({ answer }) => answer, callback),
		manifestListHoldingElementFor: (elementSelector, callback) => answerWith(uriContract.relations.manifestListHoldingElementFor(elementSelector), ({ answer }) => answer, callback),
		declaredCorrespondenceListFor: (elementSelector, callback) => answerWith(uriContract.relations.declaredCorrespondenceListFor(elementSelector), ({ answer }) => answer, callback),
		declaredCorrespondenceIndexStateFor: (callback) => answerWith(uriContract.relations.declaredCorrespondenceIndexStateFor(), ({ answer }) => answer, callback),
		manifestHoldsHubFor: (manifestSelector, hubSelector, callback) => answerWith(uriContract.relations.manifestHoldsHubFor(manifestSelector, hubSelector), ({ answer }) => answer, callback),
		layerHistoryFor: (layerKey, callback) => answerWith(uriContract.relations.layerHistoryFor(layerKey), ({ answer }) => answer, callback),
		layerVersionRecordFor: (layerVersionSelector, callback) => answerWith(uriContract.relations.layerVersionRecordFor(layerVersionSelector), ({ answer }) => answer, callback),
		manifestInventoryFor: (manifestSelector, callback) => answerWith(uriContract.relations.manifestInventoryFor(manifestSelector), ({ answer }) => answer, callback),
		rootCountsFor: (callback) => answerWith(uriContract.relations.rootCountsFor(), ({ answer }) => answer, callback),
		publishedManifestListFor: (pageSpec, callback) => answerWith(uriContract.relations.publishedManifestListFor(pageSpec), ({ answer }) => answer, callback),
		manifestStandardListFor: (manifestSelector, callback) => answerWith(uriContract.relations.manifestStandardListFor(manifestSelector), ({ answer }) => answer, callback),
		manifestElementListFor: (manifestSelector, listSpec, callback) => answerWith(uriContract.relations.manifestElementListFor(manifestSelector, listSpec), ({ answer }) => answer, callback),
		agentListFor: (pageSpec, callback) => answerWith(uriContract.relations.agentListFor(pageSpec), ({ answer }) => answer, callback),
		layerListFor: (callback) => answerWith(uriContract.relations.layerListFor(), ({ answer }) => answer, callback),
		manifestHubListFor: (manifestSelector, callback) => answerWith(uriContract.relations.manifestHubListFor(manifestSelector), ({ answer }) => answer, callback),
		hubDomainListFor: (manifestSelector, listSpec, callback) => answerWith(uriContract.relations.hubDomainListFor(manifestSelector, listSpec), ({ answer }) => answer, callback),
		hubDomainCardListFor: (manifestSelector, listSpec, callback) => answerWith(uriContract.relations.hubDomainCardListFor(manifestSelector, listSpec), ({ answer }) => answer, callback),
	};
	return { uriContractReader, uriContract };
};

module.exports = { openUriContractFile, uriContractFor, uriContractReaderFor, schemaSqlList, ASSERTION_INDEX_SQL_BY_NAME, embeddingRefListOf, decisionBlockHashListOf, URI_CONTRACT_SCHEMA, URI_CONTRACT_RULES, moduleName };
