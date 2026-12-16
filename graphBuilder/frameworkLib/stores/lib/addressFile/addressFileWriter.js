'use strict';

// Writes into the published address file, all in one transaction: every row of a publish, or none.
// Rows are never changed or deleted (the file's own triggers refuse it). A record row that is there
// already is left alone when it is the same, and refused when it differs. A source's derived rows are
// written only when its "has been indexed" row is not there yet.

const { attempt } = require('../attempt');
const { boundAsText, readAsBytes } = require('../bigText');
const { bytesAsTextColumnList } = require('./addressFile.format.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const isBytesAsText = ({ tableName, columnName }) =>
	bytesAsTextColumnList.some((column) => column.tableName === tableName && column.columnName === columnName);

const isSameColumnValue = (heldValue, givenValue) =>
	Buffer.isBuffer(heldValue) && Buffer.isBuffer(givenValue) ? heldValue.equals(givenValue) : heldValue === givenValue;

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		const statementByText = new Map();
		const prepare = (statementText) => {
			if (!statementByText.has(statementText)) {
				statementByText.set(statementText, database.prepare(statementText));
			}
			return statementByText.get(statementText);
		};

		const insertRow = ({ tableName, row }) => {
			const columnNameList = Object.keys(row);
			const placeList = columnNameList.map((columnName) =>
				isBytesAsText({ tableName, columnName }) ? boundAsText.replace('?', `@${columnName}`) : `@${columnName}`,
			);
			prepare(`INSERT INTO ${tableName} (${columnNameList.join(', ')}) VALUES (${placeList.join(', ')})`).run(row);
		};

		// --------------------------------------------------
		// INSIDE THE TRANSACTION
		// Each gives { written }, or an error that rolls the whole publish back.

		const refuseOutside = (what) => (database.inTransaction ? '' : `${moduleName}: ${what} was asked outside a transaction`);

		const findHeldRow = ({ tableName, row, identityColumnNameList }) => {
			const columnNameList = Object.keys(row);
			const selectList = columnNameList.map((columnName) =>
				isBytesAsText({ tableName, columnName }) ? `${readAsBytes(columnName)} AS ${columnName}` : columnName,
			);
			const whereText = identityColumnNameList.map((columnName) => `${columnName} = ?`).join(' AND ');
			return prepare(`SELECT ${selectList.join(', ')} FROM ${tableName} WHERE ${whereText}`).get(
				...identityColumnNameList.map((columnName) => row[columnName]),
			);
		};

		// identityColumnNameList says which columns name the row; an empty list means it is always a new row.
		const writeRecordRow = ({ tableName, row, identityColumnNameList }, callback) => {
			const refusal = refuseOutside(`writing a row of ${tableName}`);
			if (refusal || !Array.isArray(identityColumnNameList)) {
				callback(refusal || `${moduleName}: no identityColumnNameList was given for ${tableName}`);
				return;
			}
			const writeOne = () => {
				const heldRow = identityColumnNameList.length > 0 ? findHeldRow({ tableName, row, identityColumnNameList }) : undefined;
				if (!heldRow) {
					insertRow({ tableName, row });
					return { written: true };
				}
				const differentColumnName = Object.keys(row).find((columnName) => !isSameColumnValue(heldRow[columnName], row[columnName]));
				return differentColumnName ? { differentColumnName } : { written: false };
			};
			attempt({ doing: `${moduleName}: writing a row of ${tableName}`, work: writeOne }, (err, outcome) => {
				if (err) {
					callback(err);
					return;
				}
				if (outcome.differentColumnName) {
					const identityText = identityColumnNameList.map((columnName) => row[columnName]).join(' / ');
					callback(`${moduleName}: ${tableName} already holds ${identityText}, with a different ${outcome.differentColumnName}; a published row is never changed`);
					return;
				}
				callback('', outcome);
			});
		};

		// rowGroupList: [{ tableName, rowList }] in the order they are written. The completeness row counts them all.
		const writeDerivedSource = ({ completenessTableName, sourceKind, sourceIdentity, rowGroupList }, callback) => {
			const refusal = refuseOutside(`writing the rows of ${sourceKind} ${sourceIdentity}`);
			if (refusal) {
				callback(refusal);
				return;
			}
			const writeAll = () => {
				const isIndexed = prepare(`SELECT 1 FROM ${completenessTableName} WHERE sourceKind = ? AND sourceIdentity = ?`).get(
					sourceKind,
					sourceIdentity,
				);
				if (isIndexed) {
					return { written: false };
				}
				rowGroupList.forEach(({ tableName, rowList }) => rowList.forEach((row) => insertRow({ tableName, row })));
				const derivedRowCount = rowGroupList.reduce((total, { rowList }) => total + rowList.length, 0);
				insertRow({ tableName: completenessTableName, row: { sourceKind, sourceIdentity, derivedRowCount } });
				return { written: true, derivedRowCount };
			};
			attempt({ doing: `${moduleName}: writing the rows of ${sourceKind} ${sourceIdentity}`, work: writeAll }, callback);
		};

		// --------------------------------------------------
		// THE TRANSACTION
		// work(transactionWriter, done) may call the store between rows; done(err) rolls everything back.

		const writeInOneTransaction = ({ doing, work }, callback) => {
			attempt({ doing: `${doing}: beginning`, work: () => database.exec('BEGIN IMMEDIATE') }, (beginErr) => {
				if (beginErr) {
					callback(beginErr);
					return;
				}
				let isFinished = false;
				work({ writeRecordRow, writeDerivedSource }, (workErr, result) => {
					if (isFinished) {
						return;
					}
					isFinished = true;
					const endText = workErr ? 'ROLLBACK' : 'COMMIT';
					attempt({ doing: `${doing}: ${endText}`, work: () => database.exec(endText) }, (endErr) => {
						if (workErr) {
							callback(`${doing}: nothing was written: ${workErr}${endErr ? ` (and ${endErr})` : ''}`);
							return;
						}
						callback(endErr, endErr ? undefined : result);
					});
				});
			});
		};

		return { writeInOneTransaction };
	};

module.exports = moduleFunction({ moduleName });
