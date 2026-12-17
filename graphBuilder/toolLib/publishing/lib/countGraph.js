'use strict';

// How many nodes and links a graph replayed from these blocks would hold, counted without a graph, as
// replay merges them: a node is its stable ID, wherever it appears; a link is its type, its two ends and
// all its properties, and it is counted only when both ends are nodes of the manifest. A link with a
// missing end is kept apart, so that publishing can refuse it by name.
// The blocks are given one at a time, so a large manifest is never held whole.

const crypto = require('crypto');
const { forEachLine } = require('../../../frameworkLib/validators/lib/blockText/lib/forEachLine');
const { readJson } = require('./derivedRows/rowValues');

const shownDanglingCount = 3;

const edgeIdentityOf = ({ record }) => {
	const properties = record.properties || {};
	const propertyPairList = Object.keys(properties)
		.sort()
		.map((propertyName) => [propertyName, properties[propertyName]]);
	const edgeText = JSON.stringify([record.type, record.fromRef.id, record.toRef.id, propertyPairList]);
	return crypto.createHash('sha256').update(edgeText).digest('base64');
};

const makeGraphCount = () => {
	const nodeIdSet = new Set();
	const endsByEdgeIdentity = new Map();

	const recordByKind = {
		node: ({ record }) => nodeIdSet.add(record.stableId),
		edge: ({ record }) => endsByEdgeIdentity.set(edgeIdentityOf({ record }), [record.fromRef.id, record.toRef.id]),
		header: () => {},
	};

	// gives an error, or ''
	const countBlock = ({ schemaBlockRefId, blockBuffer }) => {
		let error = '';
		forEachLine({
			textBuffer: blockBuffer,
			onLine: ({ lineText, lineNumber }) => {
				if (error || lineText.length === 0) {
					return;
				}
				const { error: parseError, parsed: record } = readJson({ jsonText: lineText, doing: `block ${schemaBlockRefId} line ${lineNumber}` });
				const countRecord = parseError ? undefined : recordByKind[record.kind];
				error = parseError || (countRecord ? '' : `block ${schemaBlockRefId} line ${lineNumber}: a line of kind ${JSON.stringify(record.kind)}`);
				if (countRecord) {
					countRecord({ record });
				}
			},
		});
		return error;
	};

	const finish = () => {
		let edgeCount = 0;
		const danglingList = [];
		endsByEdgeIdentity.forEach(([fromStableId, toStableId]) => {
			if (nodeIdSet.has(fromStableId) && nodeIdSet.has(toStableId)) {
				edgeCount += 1;
				return;
			}
			danglingList.push(`${fromStableId} -> ${toStableId}`);
		});
		return {
			nodeCount: nodeIdSet.size,
			edgeCount,
			danglingCount: danglingList.length,
			danglingExampleList: danglingList.slice(0, shownDanglingCount),
		};
	};

	return { countBlock, finish };
};

module.exports = { makeGraphCount };
