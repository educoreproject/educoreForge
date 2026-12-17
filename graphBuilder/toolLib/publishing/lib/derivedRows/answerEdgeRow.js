'use strict';

// derivedAnswerEdges: one row for each link of a relationship block from a standard's node to a hub
// card (a SKOS match, or a stated correspondence whose other end is a meaning).

const { readMeaningAddress } = require('../../../../frameworkLib/addresses/readMeaningAddress');
const { filledTextOrNull } = require('./rowValues');
const { answerEdgeTypeList } = require('./derivedRowRules.json');

// The two pair members' versions by standard key, from the relationship block's header.
const versionByStandardKeyOf = ({ header }) => ({
	[header.pairA]: String(header.pairAVersion),
	[header.pairB]: String(header.pairBVersion),
});

// A subject's standard key is what its stable ID has before the first colon.
const standardKeyOf = ({ stableId }) => {
	const colonPosition = stableId.indexOf(':');
	return colonPosition === -1 ? undefined : stableId.slice(0, colonPosition);
};

// Gives the row, or undefined for an edge that is not an answer.
const answerEdgeRow = ({ schemaBlockRefId, versionByStandardKey, record }) => {
	if (!answerEdgeTypeList.includes(record.type)) {
		return undefined;
	}
	const meaning = readMeaningAddress({ address: record.toRef.id });
	if (meaning.error) {
		return undefined;
	}
	const decisionBlockHashList = record.properties && record.properties.decisionBlockHash;
	const subjectStandardVersion = versionByStandardKey[standardKeyOf({ stableId: record.fromRef.id })];
	return {
		schemaBlockRefId,
		subjectStableId: record.fromRef.id,
		subjectStandardName: record.fromRef.source,
		subjectStandardVersion: subjectStandardVersion === undefined ? null : subjectStandardVersion,
		meaningIri: record.toRef.id,
		hubSegment: meaning.hubSegment,
		hubName: record.toRef.source,
		hubVersion: meaning.hubReleaseSegment,
		relationType: record.type,
		decisionBlockHash: Array.isArray(decisionBlockHashList) ? filledTextOrNull(decisionBlockHashList[0]) : null,
	};
};

// One row for each subject, meaning, relation and decision block.
const answerEdgeIdentityOf = ({ row }) =>
	[row.subjectStableId, row.meaningIri, row.relationType, row.decisionBlockHash].join('\u0000');

module.exports = { answerEdgeRow, answerEdgeIdentityOf, versionByStandardKeyOf };
