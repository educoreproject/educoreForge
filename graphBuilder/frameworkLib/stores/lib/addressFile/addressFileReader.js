'use strict';

// What the published address file holds already: the questions publishing asks before and while it writes.
// When the file is open to write, these read on the same connection, so inside a publish they see the rows
// the publish has written so far.

const { attempt } = require('../attempt');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		const ask = ({ doing, statementText, valueList, readAll }, callback) => {
			const readRows = () => {
				const statement = database.prepare(statementText);
				return readAll ? statement.all(...valueList) : statement.get(...valueList);
			};
			attempt({ doing: `${moduleName}: ${doing}`, work: readRows }, callback);
		};

		// gives { isKnown }
		const findAgent = ({ agentIri }, callback) => {
			const request = { doing: `looking for agent ${agentIri}`, statementText: 'SELECT 1 FROM agents WHERE agentIri = ?', valueList: [agentIri] };
			ask(request, (err, row) => callback(err, err ? undefined : { isKnown: row !== undefined }));
		};

		// gives the published row with this manifest or this label, or undefined
		const findPublishedManifest = ({ manifestId, publicLabel }, callback) => {
			const request = {
				doing: `looking for manifest ${manifestId} or label ${publicLabel}`,
				statementText: 'SELECT manifestRefId, publicLabel FROM publishedManifests WHERE manifestRefId = ? OR publicLabel = ?',
				valueList: [manifestId, publicLabel],
			};
			ask(request, callback);
		};

		// gives the status row that counts, the last one, or undefined when the manifest is not published
		const findLatestStatus = ({ manifestId }, callback) => {
			const request = {
				doing: `reading the status of manifest ${manifestId}`,
				statementText: 'SELECT registrationStatus, note FROM manifestStatusChanges WHERE manifestRefId = ? ORDER BY rowId DESC LIMIT 1',
				valueList: [manifestId],
			};
			ask(request, callback);
		};

		// gives the decision block hashes that answer rows or stated correspondences cite and the file doesn't
		// hold. The format has no foreign key here, so only this question stops a citation of nothing.
		const findUnheldCitationList = (request, callback) => {
			const citingTableNameList = ['derivedAnswerEdges', 'derivedDeclaredCorrespondences'];
			const statementText = citingTableNameList
				.map(
					(tableName) =>
						`SELECT decisionBlockHash FROM ${tableName} WHERE decisionBlockHash IS NOT NULL AND decisionBlockHash NOT IN (SELECT decisionSchemaBlockHash FROM decisionSchemaBlocks)`,
				)
				.join(' UNION ');
			ask({ doing: 'looking for cited decision blocks the file does not hold', statementText, valueList: [], readAll: true }, (err, rowList) =>
				callback(err, err ? undefined : rowList.map(({ decisionBlockHash }) => decisionBlockHash)),
			);
		};

		// gives [{ decisionBlockHash, pairKey }] in pair-key order: the decision blocks a published manifest's rows cite
		// (its member blocks' answer edges and declared correspondences), as the file holds them
		const findManifestCitedDecisionBlockList = ({ manifestId }, callback) => {
			const citingTableNameList = ['derivedAnswerEdges', 'derivedDeclaredCorrespondences'];
			const citedText = citingTableNameList
				.map(
					(tableName) =>
						`SELECT citing.decisionBlockHash FROM ${tableName} AS citing JOIN publishedManifestMembers AS members ON members.schemaBlockRefId = citing.schemaBlockRefId WHERE members.manifestRefId = ? AND citing.decisionBlockHash IS NOT NULL`,
				)
				.join(' UNION ');
			const request = {
				doing: `reading the decision blocks manifest ${manifestId} cites`,
				statementText: `SELECT blocks.decisionSchemaBlockHash AS decisionBlockHash, blocks.pairKey AS pairKey FROM decisionSchemaBlocks AS blocks WHERE blocks.decisionSchemaBlockHash IN (${citedText}) ORDER BY blocks.pairKey, blocks.decisionSchemaBlockHash`,
				valueList: citingTableNameList.map(() => manifestId),
				readAll: true,
			};
			ask(request, callback);
		};

		// gives { frozenText } of a held decision block (text, as it was written), or undefined
		const readDecisionBlockText = ({ decisionBlockHash }, callback) => {
			const request = {
				doing: `reading decision block ${decisionBlockHash}`,
				statementText: 'SELECT CAST(frozenText AS TEXT) AS frozenText FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?',
				valueList: [decisionBlockHash],
			};
			ask(request, callback);
		};

		// gives a layer's version rows in the order they were published; an empty list when there is no such layer
		const findLayerVersionList = ({ layerKey }, callback) => {
			const request = {
				doing: `reading the versions of layer ${layerKey}`,
				statementText: 'SELECT * FROM layerVersions WHERE layerKey = ? ORDER BY rowid',
				valueList: [layerKey],
				readAll: true,
			};
			ask(request, callback);
		};

		// gives { isHeld }
		const findDecisionBlock = ({ decisionBlockHash }, callback) => {
			const request = {
				doing: `looking for decision block ${decisionBlockHash}`,
				statementText: 'SELECT 1 FROM decisionSchemaBlocks WHERE decisionSchemaBlockHash = ?',
				valueList: [decisionBlockHash],
			};
			ask(request, (err, row) => callback(err, err ? undefined : { isHeld: row !== undefined }));
		};

		// gives the names a standard's elements are published under, at that version
		const findStandardNameList = ({ standardKey, standardVersion }, callback) => {
			const request = {
				doing: `reading the names of ${standardKey} ${standardVersion}`,
				statementText: 'SELECT DISTINCT standardName FROM derivedElementIndex WHERE standardKey = ? AND standardVersion = ?',
				valueList: [standardKey, standardVersion],
				readAll: true,
			};
			ask(request, (err, rowList) => callback(err, err ? undefined : rowList.map(({ standardName }) => standardName)));
		};

		return { findAgent, findPublishedManifest, findLatestStatus, findDecisionBlock, findUnheldCitationList, findStandardNameList, findLayerVersionList, findManifestCitedDecisionBlockList, readDecisionBlockText };
	};

module.exports = moduleFunction({ moduleName });
