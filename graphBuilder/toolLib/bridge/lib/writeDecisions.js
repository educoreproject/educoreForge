'use strict';

// Writes the record of one bridge: every element, what was chosen and why.

const { sha256, compareText, writeCompactText } = require('./compactText');
const { describeGeneration } = require('./generation');
const { countRecords } = require('./countRecords');
const edgeTypeByPredicate = require('./edgeTypeByPredicate.json');
const {
	headerFieldList,
	recordSortKeyList,
} = require('../../../frameworkLib/validators/savedDecisions/savedDecisions.specification.json');

const makeHeader = ({ pairing, pair, linkFacts, decisionRecordList }) => {
	const { source, target } = pair;
	const { rendererVersion, producer, judgeKind, judgeSettings } = linkFacts;
	const isJudged = judgeSettings !== null;

	return {
		...describeGeneration({ pairing, rendererVersion }),
		rendererVersion,
		bridgeName: pairing.pairingName,
		labelTableDigest: sha256(writeCompactText(edgeTypeByPredicate)),
		remodelTableDigest: null,
		matchBasis: pairing.matchBasis,
		producerKind: producer,
		judgeKind,
		predicateRule: isJudged ? 'judgeSlot-v1' : null,
		...judgeSettings,
		candidateRetrieval: isJudged
			? {
					...pairing.searchSettings,
					method: pairing.searchName,
					embeddingModelVersion: target.embeddingModelVersion,
				}
			: null,
		subjectScopeDigest: null,
		sourceWindow: null,
		blindingDeclaration: pairing.hiddenNameList,
		sourceStandardName: source.sourceName,
		sourceVersion: source.version,
		sourceBaseBlockRefId: source.schemaBlockRefId,
		hubName: target.sourceName,
		hubVersion: target.version,
		hubBaseBlockRefId: target.schemaBlockRefId,
		sourceChannelDigestByKey: {},
		contentionCensus: {},
		cardinalityCensus: countRecords({ decisionRecordList }),
	};
};

// The header's fields come in the order of the specification, the names inside each in alphabetical order.
const writeHeaderText = ({ header }) => {
	const fieldTextList = headerFieldList
		.filter(({ fieldName }) => header[fieldName] !== undefined)
		.map(({ fieldName }) => `${JSON.stringify(fieldName)}:${writeCompactText(header[fieldName])}`);
	return `{${fieldTextList.join(',')}}`;
};

const compareRecords = (left, right) => {
	const decidingName = recordSortKeyList.find((fieldName) => left[fieldName] !== right[fieldName]);
	return decidingName ? compareText(left[decidingName] || '', right[decidingName] || '') : 0;
};

const writeDecisions = ({ pairing, pair, linkFacts, decisionRecordList }) => {
	const { source, target } = pair;
	const headerText = writeHeaderText({
		header: makeHeader({ pairing, pair, linkFacts, decisionRecordList }),
	});
	const recordTextList = [...decisionRecordList].sort(compareRecords).map(writeCompactText);
	const decisionBuffer = Buffer.from(
		`{"header":${headerText},"decisionRecordList":[${recordTextList.join(',')}],"refusalList":[]}`,
	);

	const pairText = `${target.standardKey}@${target.version}::${source.standardKey}@${source.version}`;
	return {
		decisionBlockHash: sha256(decisionBuffer),
		decisions: {
			pairKey: `${pairText}::${pairing.pairingName}::${linkFacts.producer}`,
			decisionBuffer,
		},
	};
};

module.exports = { writeDecisions };
