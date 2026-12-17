'use strict';

// The rows one judge decision block gives a machine layer's set: one per edge it stands for, and one abstention row per
// subject it found no card for. Ported from the old blockRowsFor and machineMemberRowsFor; no store, no clock.
//
//     machineMemberRowsOf({ member, decisionBlock, cardByStableId, subjectLabelByStableId })  ->  { memberRows } or { error }
//
// member is { pairKey, decisionBlockHash }; decisionBlock is the parsed block. A card is { uri, name }.

const rules = require('./layerSetRules.json');
const { subjectCurieOf, recordIdOf, prefixOf } = require('./layerAddresses');

const { noTermFound } = rules;
const judgeSummaryNameList = Object.keys(rules.judgeSummaryColumnByName);
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const textOrEmpty = (value) => (value === undefined || value === null ? '' : value);
const isText = (value) => typeof value === 'string' && value.length > 0;
const standardKeyOfPairKey = (pairKey) => pairKey.split('::')[1].split('@')[0];

// The old decisionBlock compareRecords: subject, then object, then predicate, then targetKey.
const compareRecords = (left, right) =>
	byCodePoint(String(left.subjectStableId), String(right.subjectStableId)) ||
	byCodePoint(String(textOrEmpty(left.objectStableId)), String(textOrEmpty(right.objectStableId))) ||
	byCodePoint(String(textOrEmpty(left.predicate)), String(textOrEmpty(right.predicate))) ||
	byCodePoint(String(left.targetKey === undefined ? '' : left.targetKey), String(right.targetKey === undefined ? '' : right.targetKey));

const fromListOf = (record) =>
	(record.instanceStableIdList === undefined ? [record.subjectStableId] : record.instanceStableIdList).map((fromStableId) => ({
		record,
		fromStableId,
		isInstance: record.instanceStableIdList !== undefined,
	}));

const justificationOf = ({ record, resolution }) => {
	const justification = record.mappingMethod === undefined || record.mappingMethod === null ? rules.methodByResolution[resolution] : record.mappingMethod;
	return rules.justificationList.includes(justification) ? { justification } : { error: `mapping_justification ${JSON.stringify(justification)} is not one of ${rules.justificationList.join(', ')}` };
};

const judgeColumnsOf = (record) => ({
	...Object.fromEntries(
		judgeSummaryNameList.map((name) => [
			rules.judgeSummaryColumnByName[name],
			record.judge !== undefined && record.judge.judgeSummary !== undefined ? record.judge.judgeSummary[name] : '',
		])
	),
	[rules.rationaleColumn]: record.judge !== undefined && record.judge.rationale !== undefined ? record.judge.rationale : '',
});

const machineMemberRowsOf = ({ member, decisionBlock, cardByStableId, subjectLabelByStableId }) => {
	if (!decisionBlock || !decisionBlock.header || !Array.isArray(decisionBlock.decisionRecordList)) {
		return { error: `member ${member.pairKey}: the decision block has no header or record list` };
	}
	const { header, decisionRecordList } = decisionBlock;
	if (!rules.machineProducerKindList.includes(header.producerKind)) {
		return { error: `member ${member.pairKey} has producerKind '${header.producerKind}'; a machine layer renders ${rules.machineProducerKindList.join(', ')} blocks only` };
	}
	const standardKey = standardKeyOfPairKey(member.pairKey);
	const standardName = header.sourceStandardName;
	const standardVersion = String(header.sourceVersion);
	const hubName = header.hubName;
	const hubVersion = String(header.hubVersion);
	const subjectPrefixList = [...new Set(decisionRecordList.flatMap((record) => fromListOf(record).map(({ fromStableId }) => prefixOf(fromStableId))))];
	const objectSource = rules.legacyHubSourcePattern.replace('{hubName}', hubName);

	const isFannedOut = decisionRecordList.some((record) => record.instanceStableIdList !== undefined);
	const carriesSummary = decisionRecordList.some((record) => record.judge !== undefined && record.judge.judgeSummary !== undefined);
	const carriesRationale = decisionRecordList.some((record) => record.judge !== undefined && record.judge.rationale !== undefined);
	const conditionalColumnList = [
		...(isFannedOut ? [rules.judgedSubjectColumn] : []),
		...(carriesSummary ? Object.values(rules.judgeSummaryColumnByName) : []),
		...(carriesRationale ? [rules.rationaleColumn] : []),
	];

	const pickedList = decisionRecordList
		.filter((record) => isText(record.objectStableId) && typeof record.predicate === 'string')
		.sort(compareRecords)
		.flatMap(fromListOf);
	const abstentionList = decisionRecordList
		.filter((record) => !isText(record.objectStableId))
		.sort((left, right) => byCodePoint(left.subjectStableId, right.subjectStableId))
		.flatMap(fromListOf);

	const subjectExpansionByPrefix = {};
	const rowList = [];
	const addRow = ({ fromStableId, record, predicateId, objectId, objectStableId, rowPart }) => {
		if (!subjectPrefixList.some((prefix) => fromStableId.startsWith(`${prefix}:`))) {
			return { error: `the subject '${fromStableId}' has no CURIE prefix` };
		}
		const subjectMade = subjectCurieOf({ stableId: fromStableId, standardName, standardVersion, standardKey });
		if (subjectMade.error) {
			return { error: subjectMade.error };
		}
		const judgedMade = subjectCurieOf({ stableId: record.subjectStableId, standardName, standardVersion, standardKey });
		if (judgedMade.error) {
			return { error: `judged subject: ${judgedMade.error}` };
		}
		const recordMade = recordIdOf({
			decisionBlockHash: member.decisionBlockHash,
			subject: { stableId: fromStableId, standardName, standardVersion },
			predicateCurie: predicateId,
			object: { stableId: objectStableId, standardName: hubName, standardVersion: hubVersion },
		});
		if (recordMade.error) {
			return { error: `record_id of ${fromStableId}: ${recordMade.error}` };
		}
		subjectExpansionByPrefix[subjectMade.prefix] = subjectMade.expansion;
		rowList.push({
			subjectStableId: fromStableId,
			row: {
				[rules.recordIdColumn]: recordMade.recordId,
				subject_id: subjectMade.subjectCurie,
				[rules.subjectLabelColumn]: isText(subjectLabelByStableId[fromStableId]) ? subjectLabelByStableId[fromStableId] : '',
				predicate_id: predicateId,
				object_id: objectId,
				subject_source: subjectMade.expansion,
				subject_source_version: standardVersion,
				object_source: objectSource,
				object_source_version: hubVersion,
				source_label: textOrEmpty(record.sourceLabel),
				[rules.judgedSubjectColumn]: judgedMade.subjectCurie,
				...rowPart,
			},
		});
		return {};
	};

	for (const { record, fromStableId } of pickedList) {
		const justified = justificationOf({ record, resolution: record.resolution });
		if (justified.error) {
			return { error: `member ${member.pairKey}: ${justified.error}` };
		}
		const card = cardByStableId[record.objectStableId];
		if (!card || !isText(card.uri) || !isText(card.name)) {
			return { error: `member ${member.pairKey}: the object ${record.objectStableId} has no card with an address and a name` };
		}
		const isJudged = record.resolution === 'judged';
		const added = addRow({
			fromStableId,
			record,
			predicateId: `skos:${record.predicate}`,
			objectId: card.uri,
			objectStableId: record.objectStableId,
			rowPart: {
				mapping_justification: justified.justification,
				object_label: card.name,
				confidence: isJudged ? record.confidence : '',
				mapping_tool: isJudged ? record.judge.judgeModel : '',
				mapping_tool_version: isJudged ? record.judge.rendererVersion : '',
				predicate_asserted_by: record.predicateAssertedBy,
				...judgeColumnsOf(record),
			},
		});
		if (added.error) {
			return { error: `member ${member.pairKey}: ${added.error}` };
		}
	}
	for (const { record, fromStableId } of abstentionList) {
		const resolution = record.resolution === undefined || record.resolution === null ? rules.resolutionByProducerKind[header.producerKind] : record.resolution;
		const justified = justificationOf({ record, resolution });
		if (justified.error) {
			return { error: `member ${member.pairKey}: the abstention of ${fromStableId}: ${justified.error}` };
		}
		const isJudged = resolution === 'judged' && record.judge !== undefined;
		const added = addRow({
			fromStableId,
			record,
			predicateId: noTermFound.predicateId,
			objectId: noTermFound.objectId,
			objectStableId: noTermFound.objectId,
			rowPart: {
				mapping_justification: justified.justification,
				object_label: '',
				confidence: '',
				mapping_tool: isJudged ? record.judge.judgeModel : '',
				mapping_tool_version: isJudged ? record.judge.rendererVersion : '',
				predicate_asserted_by: '',
				...judgeColumnsOf({}),
				mapping_cardinality: noTermFound.cardinality,
				comment:
					record.abstained === true
						? noTermFound.abstainedCommentText
						: `${noTermFound.noCardCommentStart}${record.classification === undefined ? noTermFound.unclassifiedText : record.classification}${record.reason === undefined || record.reason === null ? '' : ` (${record.reason})`}`,
			},
		});
		if (added.error) {
			return { error: `member ${member.pairKey}: ${added.error}` };
		}
	}
	const recordIdList = rowList.map(({ row }) => row[rules.recordIdColumn]);
	if (new Set(recordIdList).size !== recordIdList.length) {
		return { error: `member ${member.pairKey}: record_id is not unique (${recordIdList.length} rows, ${new Set(recordIdList).size} distinct)` };
	}
	return {
		memberRows: {
			member: { pairKey: member.pairKey, decisionBlockHash: member.decisionBlockHash },
			standardKey,
			standardName,
			standardVersion,
			blockHeaderSummary: {
				bridgeName: header.bridgeName,
				pluginVersion: header.pluginVersion,
				declarationDigest: header.declarationDigest,
				judgeKind: header.judgeKind,
				frameworkFingerprint: header.frameworkFingerprint,
			},
			conditionalColumnList,
			hasNoTermFound: abstentionList.length > 0,
			subjectExpansionByPrefix,
			rowList,
		},
	};
};

module.exports = { machineMemberRowsOf };
