'use strict';

// The derived rows of a mapping layer version: its counts (derivedLayerVersionCounts) and, for a
// person's set published without record_id, each row's address (derivedCuratedAssertionIds). Both are
// worked out from the version's row and the texts of its decision blocks alone.
//
//     layerVersionCountRows({ layerKey, versionTag, hubList, memberList, frozenTextByHash | countedByHash })
//         gives { error, countRowList }: per standard and per hub, the rows, those that name an object
//         (mapped) and those that don't (abstained), summed over the members, ordered by scope and name.
//         Give the members' texts, or (for blocks too big to hold together) each one's countsOfDecisionText.
//     countsOfDecisionText({ decisionBlockHash, frozenText }) gives { error, rowCount, mappedCount, abstainedCount }
//     curatedAssertionIdRows({ layerKey, versionTag, decisionBlockHash, frozenText, standardList, hubList })
//         gives { error, curatedAssertionIdRowList, leftOutRowList }
//
// A curated row's address is a machine row's with its ONE author added as a fourth line of the hash, so
// two raters asserting one triple are two records. A row whose subject is of no listed standard, or which
// has no author or several, gets no address: that is how the published rows were made, so it is kept,
// and the rows left out are named in leftOutRowList rather than passed over in silence.

const { readJson, isFilledText } = require('./rowValues');
const {
	layerMemberPairKey,
	setColumnByRole,
	setColumnByRoleForCounts,
	setCommentStart,
	setObjectSourceVersionLineStart,
	setAuthorSeparator,
	noTermFoundObjectList,
	absoluteAddressPattern,
} = require('./derivedRowRules.json');
const {
	writeNodeAddress,
	writePredicateAddress,
	noMatchObjectAddress,
	assertionIdWithAuthor,
} = require('../../../../frameworkLib/addresses/writeAssertionId');

const absoluteAddress = new RegExp(absoluteAddressPattern);

const tableLineListOf = ({ frozenText }) => frozenText.split('\n').filter((lineText) => lineText.length > 0 && !lineText.startsWith(setCommentStart));

// gives { error, rowCount, mappedCount, abstainedCount }: a machine block's records, or a set's rows
const countsOfDecisionText = ({ decisionBlockHash, frozenText }) => {
	if (frozenText.charAt(0) === '{') {
		const { error, parsed } = readJson({ jsonText: frozenText, doing: `decision block ${decisionBlockHash}` });
		if (error || !Array.isArray(parsed.decisionRecordList)) {
			return { error: error || `decision block ${decisionBlockHash} has no decisionRecordList` };
		}
		const mappedCount = parsed.decisionRecordList.filter(({ objectStableId }) => isFilledText(objectStableId)).length;
		return { error: '', rowCount: parsed.decisionRecordList.length, mappedCount, abstainedCount: parsed.decisionRecordList.length - mappedCount };
	}
	const tableLineList = tableLineListOf({ frozenText });
	const objectPosition = tableLineList.length ? tableLineList[0].split('\t').indexOf(setColumnByRoleForCounts.object) : -1;
	const rowLineList = tableLineList.slice(1);
	const abstainedCount = rowLineList.filter((lineText) => noTermFoundObjectList.includes(lineText.split('\t')[objectPosition])).length;
	return { error: '', rowCount: rowLineList.length, mappedCount: rowLineList.length - abstainedCount, abstainedCount };
};

const keyBeforeVersion = (pairKeyPart) => pairKeyPart.slice(0, pairKeyPart.indexOf(layerMemberPairKey.versionMarker));

const layerVersionCountRows = ({ layerKey, versionTag, hubList, memberList, frozenTextByHash, countedByHash }) => {
	const where = `layer '${layerKey}' version '${versionTag}'`;
	if ((frozenTextByHash === undefined) === (countedByHash === undefined)) {
		return { error: `${where}: give the members' texts or their counts, one of the two` };
	}
	const hubNameByHubKey = Object.fromEntries(hubList.map(({ hubKey, hubName }) => [hubKey, hubName]));
	const countByScopeSlot = new Map();
	const addTo = ({ countScope, scopeName, counted }) => {
		const scopeSlot = `${countScope}\u0000${scopeName}`;
		const soFar = countByScopeSlot.get(scopeSlot) || { layerKey, versionTag, countScope, scopeName, rowCount: 0, mappedCount: 0, abstainedCount: 0 };
		countByScopeSlot.set(scopeSlot, {
			...soFar,
			rowCount: soFar.rowCount + counted.rowCount,
			mappedCount: soFar.mappedCount + counted.mappedCount,
			abstainedCount: soFar.abstainedCount + counted.abstainedCount,
		});
	};
	for (const { pairKey, decisionBlockHash } of memberList) {
		const [hubPart = '', standardPart = ''] = pairKey.split(layerMemberPairKey.partSeparator);
		const hubName = hubNameByHubKey[keyBeforeVersion(hubPart)];
		const standardKey = keyBeforeVersion(standardPart);
		if (hubName === undefined || !isFilledText(standardKey)) {
			return { error: `${where}: member ${pairKey} names a hub the version's hub list doesn't, or no standard` };
		}
		const frozenText = frozenTextByHash && frozenTextByHash[decisionBlockHash];
		if (countedByHash === undefined && !isFilledText(frozenText)) {
			return { error: `${where}: decision block ${decisionBlockHash} is not held` };
		}
		if (countedByHash !== undefined && countedByHash[decisionBlockHash] === undefined) {
			return { error: `${where}: decision block ${decisionBlockHash} was not counted` };
		}
		const counted = countedByHash === undefined ? countsOfDecisionText({ decisionBlockHash, frozenText }) : countedByHash[decisionBlockHash];
		if (counted.error) {
			return { error: `${where}: ${counted.error}` };
		}
		addTo({ countScope: 'standard', scopeName: standardKey, counted });
		addTo({ countScope: 'hub', scopeName: hubName, counted });
	}
	const countRowList = [...countByScopeSlot.keys()].sort().map((scopeSlot) => countByScopeSlot.get(scopeSlot));
	return { error: '', countRowList };
};

// the node address of a set's object: the no-match term, an address already, or a card of the hub
const objectNodeOf = ({ objectStableId, hubName, objectVersion }) =>
	objectStableId === noTermFoundObjectList[0] ? { stableId: noMatchObjectAddress } : { sourceName: hubName, version: objectVersion, stableId: objectStableId };

const curatedAssertionIdRows = ({ layerKey, versionTag, decisionBlockHash, frozenText, standardList, hubList }) => {
	const where = `layer '${layerKey}' version '${versionTag}', decision block ${decisionBlockHash}`;
	if (frozenText.charAt(0) === '{') {
		return { error: '', curatedAssertionIdRowList: [], leftOutRowList: [] };
	}
	const objectVersionLine = frozenText.split('\n').find((lineText) => lineText.startsWith(setObjectSourceVersionLineStart));
	const objectVersionRead = objectVersionLine === undefined ? { error: '', parsed: undefined } : readJson({ jsonText: objectVersionLine.slice(setObjectSourceVersionLineStart.length), doing: `${where}: its object_source_version line` });
	if (objectVersionRead.error) {
		return { error: objectVersionRead.error };
	}
	const tableLineList = tableLineListOf({ frozenText });
	const columnList = tableLineList.length ? tableLineList[0].split('\t') : [];
	if (columnList.includes(setColumnByRole.recordId)) {
		return { error: '', curatedAssertionIdRowList: [], leftOutRowList: [] };
	}
	const standardNameByPrefix = Object.fromEntries(standardList.map(({ standardKey, standardName }) => [standardKey, standardName]));
	const hubName = hubList[0].hubName;
	const curatedAssertionIdRowList = [];
	const leftOutRowList = [];
	tableLineList.slice(1).forEach((lineText, lineIndex) => {
		const rowOrdinal = lineIndex + 1;
		// made over the cells, as the published rows were (setDecisionRows)
		const setRow = Object.fromEntries(lineText.split('\t').map((cell, cellIndex) => [columnList[cellIndex], cell]));
		const subjectStableId = setRow[setColumnByRole.subject];
		const subjectStandardName = isFilledText(subjectStableId) ? standardNameByPrefix[subjectStableId.slice(0, subjectStableId.indexOf(':'))] : undefined;
		const authorList = (setRow[setColumnByRoleForCounts.author] || '').split(setAuthorSeparator).filter(isFilledText);
		const { error: predicateError, predicateAddress } = writePredicateAddress({ predicate: setRow[setColumnByRoleForCounts.predicate] || '' });
		const why =
			subjectStandardName === undefined ? 'its subject is of no listed standard'
			: authorList.length !== 1 || !absoluteAddress.test(authorList[0]) ? `it has ${authorList.length} authors, not one address`
			: predicateError ? predicateError
			: '';
		if (why) {
			leftOutRowList.push({ rowOrdinal, why });
			return;
		}
		const fromNode = { sourceName: subjectStandardName, version: setRow[setColumnByRoleForCounts.subjectVersion], stableId: subjectStableId };
		const toNode = objectNodeOf({ objectStableId: setRow[setColumnByRoleForCounts.object], hubName, objectVersion: objectVersionRead.parsed });
		const assertionId = assertionIdWithAuthor({ decisionBlockHash, fromNode, predicateAddress, toNode, authorAddress: authorList[0] });
		curatedAssertionIdRowList.push({ layerKey, versionTag, decisionBlockHash, rowOrdinal, assertionId });
	});
	return { error: '', curatedAssertionIdRowList, leftOutRowList };
};

module.exports = { layerVersionCountRows, curatedAssertionIdRows, countsOfDecisionText };
