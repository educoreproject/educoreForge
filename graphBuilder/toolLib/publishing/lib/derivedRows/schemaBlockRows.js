'use strict';

// The derived rows of one schema block, in one walk through its text, one line at a time (a base
// block can be 476 MB, too big to hold as one string):
//   a base block:         derivedElementIndex and derivedHubCards
//   a relationship block: derivedAnswerEdges and derivedDeclaredCorrespondences
//   any other block:      none
// and, from a block of any kind, what is published with it: the decision blocks its edges cite, and the
// vectors its nodes point to.
// Gives { error, elementRowList, hubCardRowList, answerEdgeRowList, declaredCorrespondenceRowList,
// citedDecisionBlockHashList, embeddingRefList }.
//
// standardNameByStandardKey names the relationship block's two pair members. Publishing reads it from
// the base blocks' element rows; it is needed only when the block states a correspondence.

const { forEachLine } = require('../../../../frameworkLib/validators/lib/blockText/lib/forEachLine');
const { readJson, isFilledText } = require('./rowValues');
const { elementIndexRow } = require('./elementIndexRow');
const { hubCardRow } = require('./hubCardRow');
const { answerEdgeRow, answerEdgeIdentityOf, versionByStandardKeyOf } = require('./answerEdgeRow');
const { declaredCorrespondenceRow, declaredCorrespondenceIdentityOf, pairMemberListOf } = require('./declaredCorrespondenceRow');
const { rowKindByBlockType, lineKindByName, lineMarkerByKind, citationMarker, vectorMarker } = require('./derivedRowRules.json');

// A list that keeps the first of rows with the same identity.
const makeDistinctList = ({ identityOf }) => {
	const rowList = [];
	const identitySet = new Set();
	const add = (row) => {
		const identity = identityOf({ row });
		if (!identitySet.has(identity)) {
			identitySet.add(identity);
			rowList.push(row);
		}
	};
	return { rowList, add };
};

// --------------------------------------------------
// ONE LINE OF EACH KIND OF BLOCK

const makeBaseLineReader = ({ schemaBlockRefId, header, rowListByTable }) => ({
	lineKind: lineKindByName.node,
	readRecord: ({ record }) => {
		const card = hubCardRow({ schemaBlockRefId, record });
		if (card.error) {
			return card.error;
		}
		if (card.hubCardRow) {
			rowListByTable.hubCardRowList.push(card.hubCardRow);
		}
		rowListByTable.elementRowList.push(elementIndexRow({ schemaBlockRefId, header, record }));
		return '';
	},
});

const makeRelationshipLineReader = ({ schemaBlockRefId, header, standardNameByStandardKey, rowListByTable }) => {
	const versionByStandardKey = versionByStandardKeyOf({ header });
	const pairMemberList = pairMemberListOf({ header });
	const answerEdges = makeDistinctList({ identityOf: answerEdgeIdentityOf });
	const declaredCorrespondences = makeDistinctList({ identityOf: declaredCorrespondenceIdentityOf });
	rowListByTable.answerEdgeRowList = answerEdges.rowList;
	rowListByTable.declaredCorrespondenceRowList = declaredCorrespondences.rowList;
	return {
		lineKind: lineKindByName.edge,
		readRecord: ({ record, lineNumber }) => {
			const answerRow = answerEdgeRow({ schemaBlockRefId, versionByStandardKey, record });
			if (answerRow) {
				answerEdges.add(answerRow);
			}
			const declared = declaredCorrespondenceRow({
				schemaBlockRefId,
				pairMemberList,
				standardNameByStandardKey,
				record,
				lineNumber,
			});
			if (declared.declaredCorrespondenceRow) {
				declaredCorrespondences.add(declared.declaredCorrespondenceRow);
			}
			return declared.error;
		},
	};
};

const lineReaderMakerByRowKind = {
	elementsAndCards: makeBaseLineReader,
	answersAndCorrespondences: makeRelationshipLineReader,
	none: () => ({ lineKind: undefined }),
};

// An edge that cites a decision block carries its hash as the only value of decisionBlockHash. The rows hold
// one hash, so a list of more is refused rather than read in part (none of the 109 real blocks has one).
const citedHashOf = ({ record }) => {
	const hashList = record.properties && record.properties.decisionBlockHash;
	if (!Array.isArray(hashList)) {
		return { citedHash: undefined };
	}
	if (hashList.length > 1) {
		return { error: `cites ${hashList.length} decision blocks in one decisionBlockHash list, and a row holds one` };
	}
	return { citedHash: typeof hashList[0] === 'string' ? hashList[0] : undefined };
};

// --------------------------------------------------
// THE WALK

const schemaBlockRows = ({ schemaBlockRefId, blockBuffer, standardNameByStandardKey = {} }) => {
	const rowListByTable = { elementRowList: [], hubCardRowList: [], answerEdgeRowList: [], declaredCorrespondenceRowList: [] };
	const citedHashSet = new Set();
	const embeddingRefSet = new Set();
	let lineReader;
	let error = '';

	const readHeader = ({ lineText }) => {
		const { error: parseError, parsed: header } = readJson({ jsonText: lineText, doing: `block ${schemaBlockRefId}: the header` });
		if (parseError) {
			return parseError;
		}
		const makeLineReader = lineReaderMakerByRowKind[rowKindByBlockType[header.blockType]];
		if (!makeLineReader) {
			return `block ${schemaBlockRefId}: no derived rows are known for the block type ${JSON.stringify(header.blockType)} (derivedRowRules.json rowKindByBlockType)`;
		}
		lineReader = makeLineReader({ schemaBlockRefId, header, standardNameByStandardKey, rowListByTable });
		return '';
	};

	// The markers only spare most lines the parse; the parsed kind decides.
	const readLine = ({ lineText, lineNumber }) => {
		const mayBeRowLine = lineReader.lineKind !== undefined && lineText.includes(lineMarkerByKind[lineReader.lineKind]);
		const mayCite = lineText.includes(lineMarkerByKind.edge) && lineText.includes(citationMarker);
		const mayPointToVector = lineText.includes(lineMarkerByKind.node) && lineText.includes(vectorMarker);
		if (!mayBeRowLine && !mayCite && !mayPointToVector) {
			return '';
		}
		const { error: parseError, parsed: record } = readJson({ jsonText: lineText, doing: `block ${schemaBlockRefId} line ${lineNumber}` });
		if (parseError) {
			return parseError;
		}
		const { citedHash, error: citationError } = record.kind === lineKindByName.edge ? citedHashOf({ record }) : {};
		if (citationError) {
			return `block ${schemaBlockRefId} line ${lineNumber}: ${citationError}`;
		}
		if (citedHash !== undefined) {
			citedHashSet.add(citedHash);
		}
		if (record.kind === lineKindByName.node && isFilledText(record.embeddingRef)) {
			embeddingRefSet.add(record.embeddingRef);
		}
		return record.kind === lineReader.lineKind ? lineReader.readRecord({ record, lineNumber }) : '';
	};

	forEachLine({
		textBuffer: blockBuffer,
		onLine: ({ lineText, lineNumber }) => {
			if (error || lineText.length === 0) {
				return;
			}
			error = lineReader === undefined ? readHeader({ lineText }) : readLine({ lineText, lineNumber });
		},
	});
	return error
		? { error }
		: { error: '', ...rowListByTable, citedDecisionBlockHashList: [...citedHashSet], embeddingRefList: [...embeddingRefSet] };
};

module.exports = { schemaBlockRows };
