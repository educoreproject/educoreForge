'use strict';

// The derived rows of a decision block a machine made ({ header, decisionRecordList }), in one walk,
// so that a no-match row and its assertion row can never disagree about their ordinal:
//   blockFormRow       derivedAssertionBlocks: the block's form and its subject standard
//   assertionRowList   derivedAssertions: one row for each subject of each record, no-match ones included
//   abstentionRowList  derivedAbstentionRecords: one row for each no-match subject, at its assertion's ordinal
// A record about several instances gives one row for each instance, the same one once.
//
// The JSON columns are compared as text by the website and by the rebuild check, so the order of
// their fields is fixed here and must not change. A field a record lacks is left out of
// assertionRecordJson and is null in abstentionRecordJson: that is what was published.

const {
	writeAssertionId,
	writePredicateAddress,
	writePredicateCurie,
	noMatchPredicate,
	noMatchObject,
	noMatchObjectAddress,
} = require('../../../../frameworkLib/addresses/writeAssertionId');
const { isFilledText, filledTextOrNull, nullIfAbsent } = require('./rowValues');
const { blockFormByShape } = require('./derivedRowRules.json');
const savedDecisionsSpecification = require('../../../../frameworkLib/validators/savedDecisions/savedDecisions.specification.json');

// The match bases a saved decision block may have: the validator's list, the one the bridge writes by.
const knownMatchBasisList = savedDecisionsSpecification.headerFieldList.find(({ fieldName }) => fieldName === 'matchBasis').allowedValueList;

// Every assertion address names both standards and versions.
const requiredHeaderFieldList = ['sourceStandardName', 'sourceVersion', 'hubName', 'hubVersion'];

const isMappedRecord = ({ record }) => isFilledText(record.objectStableId);

// --------------------------------------------------
// THE JSON COLUMNS

const assertionRecordJsonOf = ({ header, record, subjectStableId }) =>
	JSON.stringify({
		subjectStableId,
		judgedSubjectStableId: record.subjectStableId,
		predicate: record.predicate,
		objectStableId: record.objectStableId,
		resolution: record.resolution,
		confidence: record.confidence,
		mappingMethod: record.mappingMethod,
		judgeIdentity: record.judge && record.judge.judgeModel,
		subjectSource: header.sourceStandardName,
		subjectVersion: header.sourceVersion,
		objectSource: header.hubName,
		objectVersion: header.hubVersion,
	});

const interpretationEntryJsonOf = ({ assertionId, predicateCurie, objectStableId, header, record }) =>
	JSON.stringify({
		assertionId,
		predicate: predicateCurie,
		object: objectStableId,
		hubName: header.hubName,
		hubVersion: String(header.hubVersion),
		resolution: nullIfAbsent(record.resolution),
		confidence: nullIfAbsent(record.confidence),
		judgedSubjectStableId: record.subjectStableId,
	});

const judgeOf = ({ judge }) =>
	judge !== null && typeof judge === 'object' && !Array.isArray(judge)
		? {
				judgeModel: nullIfAbsent(judge.judgeModel),
				category: nullIfAbsent(judge.category),
				choice: nullIfAbsent(judge.choice),
				rationale: nullIfAbsent(judge.rationale),
			}
		: null;

const versionTextOrNull = (version) => (version === undefined ? null : String(version));

const abstentionRecordJsonOf = ({ header, record, subjectStableId }) =>
	JSON.stringify({
		subjectStableId,
		judgedSubjectStableId: nullIfAbsent(record.subjectStableId),
		classification: nullIfAbsent(record.classification),
		reason: nullIfAbsent(record.reason),
		resolution: nullIfAbsent(record.resolution),
		abstained: nullIfAbsent(record.abstained),
		confidence: nullIfAbsent(record.confidence),
		mappingMethod: nullIfAbsent(record.mappingMethod),
		judge: judgeOf({ judge: record.judge }),
		producerKind: nullIfAbsent(header.producerKind),
		matchBasis: nullIfAbsent(header.matchBasis),
		bridgeName: nullIfAbsent(header.bridgeName),
		judgeKind: nullIfAbsent(header.judgeKind),
		subjectSource: nullIfAbsent(header.sourceStandardName),
		subjectVersion: versionTextOrNull(header.sourceVersion),
		objectSource: nullIfAbsent(header.hubName),
		objectVersion: versionTextOrNull(header.hubVersion),
	});

// --------------------------------------------------
// ONE SUBJECT

const assertionAddressOf = ({ decisionBlockHash, header, subjectStableId, predicateCurie, objectStableId, isMapped }) => {
	const { error, predicateAddress } = writePredicateAddress({ predicate: predicateCurie });
	if (error) {
		return { error };
	}
	const toNode = isMapped
		? { sourceName: header.hubName, version: String(header.hubVersion), stableId: objectStableId }
		: { stableId: noMatchObjectAddress };
	const fromNode = { sourceName: header.sourceStandardName, version: String(header.sourceVersion), stableId: subjectStableId };
	return { error: '', assertionId: writeAssertionId({ decisionBlockHash, fromNode, predicateAddress, toNode }) };
};

// --------------------------------------------------
// THE BLOCK

const machineDecisionRows = ({ decisionBlockHash, block }) => {
	const { header, decisionRecordList } = block;
	const where = `decision block ${decisionBlockHash}`;
	const absentFieldList = requiredHeaderFieldList.filter((fieldName) => header[fieldName] === undefined || header[fieldName] === null || header[fieldName] === '');
	if (absentFieldList.length) {
		return { error: `${where}: its header has no ${absentFieldList.join(', ')}, which every assertion address needs` };
	}
	if (!knownMatchBasisList.includes(header.matchBasis)) {
		return { error: `${where}: its match basis ${JSON.stringify(header.matchBasis)} is not one a saved decision block may have (${knownMatchBasisList.join(', ')})` };
	}
	const blockFormRow = {
		decisionBlockHash,
		blockForm: blockFormByShape.machine,
		subjectStandardName: filledTextOrNull(header.sourceStandardName),
		subjectStandardVersion: String(header.sourceVersion),
		edgeShapeFault: null,
		objectSourceVersionJson: null,
	};

	const assertionRowList = [];
	const abstentionRowList = [];
	for (let recordIndex = 0; recordIndex < decisionRecordList.length; recordIndex++) {
		const record = decisionRecordList[recordIndex];
		const isMapped = isMappedRecord({ record });
		const predicateCurie = isMapped ? writePredicateCurie({ predicate: record.predicate }) : noMatchPredicate;
		const objectStableId = isMapped ? record.objectStableId : noMatchObject;
		const subjectStableIdList = [...new Set(record.instanceStableIdList === undefined ? [record.subjectStableId] : record.instanceStableIdList)];
		for (const subjectStableId of subjectStableIdList) {
			const address = assertionAddressOf({ decisionBlockHash, header, subjectStableId, predicateCurie, objectStableId, isMapped });
			if (address.error || !isFilledText(subjectStableId)) {
				return { error: `${where} record ${recordIndex}: no assertion address for the subject ${JSON.stringify(subjectStableId)} ${address.error}` };
			}
			const { assertionId } = address;
			assertionRowList.push({
				decisionBlockHash,
				rowOrdinal: assertionRowList.length + 1,
				subjectStableId,
				assertionId,
				assertionRecordJson: isMapped ? assertionRecordJsonOf({ header, record, subjectStableId }) : null,
				interpretationEntryJson: interpretationEntryJsonOf({ assertionId, predicateCurie, objectStableId, header, record }),
			});
			if (!isMapped) {
				abstentionRowList.push({
					decisionBlockHash,
					rowOrdinal: assertionRowList.length,
					abstentionRecordJson: abstentionRecordJsonOf({ header, record, subjectStableId }),
				});
			}
		}
	}
	return { error: '', blockFormRow, assertionRowList, abstentionRowList };
};

module.exports = { machineDecisionRows };
