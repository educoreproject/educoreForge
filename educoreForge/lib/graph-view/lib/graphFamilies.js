'use strict';

// graphFamilies.js — the rows of the graph, read through the caller's query function, one family at a time (graph-view,
// Phase 5). Callback style; one statement at a time, never two at once. Paging is KEYSET on a unique order column (the first
// column of every paged statement): page n+1 asks for rows strictly after the last order value of page n, and a page whose
// order does not strictly increase is refused, never merged.
//
//   queryFunction({ cypherText }, callback(errorText, { rowList }))   the caller's road to the graph (a bolt session in a
//                                                                      build; demoQ.sh's read-only HTTP road for demo)
//   readGraphFacts({ graphStatements, graphNames, queryFunction }, callback(errorText, { standardVersionBySourceKey, hubRowList }))
//   readRowFamily({ familyName, graphStatements, graphNames, graphFacts, queryFunction, pageRowLimit, identitySampleSize,
//                   meaningRowList }, callback(errorText, { rowList, pageCount, sampleKindCountByIsTerm? }))

const PAGE_ROW_LIMIT_MAXIMUM = 5000;

const askOnce = ({ queryFunction, statement }, callback) => {
	if (statement.error) {
		return callback(statement.error);
	}
	queryFunction({ cypherText: statement.cypherText }, (errorText, answer) => {
		if (errorText) {
			return callback(`graph-view: the query function failed: ${errorText}`);
		}
		if (!answer || !Array.isArray(answer.rowList)) {
			return callback('graph-view REFUSED: the query function answered without a rowList');
		}
		callback('', answer.rowList);
	});
};

const pagedRowListOf = ({ queryFunction, statementForPage, pageRowLimit }, callback) => {
	const rowList = [];
	let pageCount = 0;
	const askPage = (afterOrderText) => {
		askOnce({ queryFunction, statement: statementForPage(afterOrderText) }, (errorText, pageRowList) => {
			if (errorText) {
				return callback(`page ${pageCount + 1}: ${errorText}`);
			}
			pageCount += 1;
			let previousOrderText = afterOrderText;
			for (const oneRow of pageRowList) {
				if (typeof oneRow[0] !== 'string' || !(oneRow[0] > previousOrderText)) {
					return callback(`graph-view REFUSED: page ${pageCount} is not strictly after ${JSON.stringify(previousOrderText)} at ${JSON.stringify(oneRow[0])}: an overlap or a reorder; nothing merged`);
				}
				previousOrderText = oneRow[0];
				rowList.push(oneRow);
			}
			if (pageRowList.length < pageRowLimit) {
				return callback('', { rowList, pageCount });
			}
			askPage(previousOrderText);
		});
	};
	askPage('');
};

const nodeOf = (columnList) => ({ stableId: columnList[0], source: columnList[1], role: columnList[2] });

const readGraphFacts = ({ graphStatements, graphNames, queryFunction } = {}, callback) => {
	askOnce({ queryFunction, statement: graphStatements.statementFor('standardVersionList') }, (versionError, versionRowList) => {
		if (versionError) {
			return callback(`standard versions: ${versionError}`);
		}
		askOnce({ queryFunction, statement: graphStatements.statementFor('hubList') }, (hubError, hubAnswerRowList) => {
			if (hubError) {
				return callback(`hubs: ${hubError}`);
			}
			const standardVersionBySourceKey = {};
			const versionPartIndex = graphNames.standardVersion.partNameList.indexOf(graphNames.standardVersion.versionPropertyName);
			const namePartIndex = graphNames.standardVersion.partNameList.indexOf(graphNames.standardVersion.nameProperty);
			if (versionPartIndex === -1 || namePartIndex === -1) {
				return callback(`graph-view REFUSED: the standard version template parts ${JSON.stringify(graphNames.standardVersion.partNameList)} hold neither its name nor its version property`);
			}
			versionRowList.forEach((oneRow) => {
				standardVersionBySourceKey[oneRow[namePartIndex]] = oneRow[versionPartIndex];
			});
			const hubRowList = hubAnswerRowList.map((oneRow) => {
				const partValueByName = {};
				graphNames.hub.partNameList.forEach((partName, partIndex) => {
					partValueByName[partName] = oneRow[partIndex];
				});
				return partValueByName;
			});
			callback('', { standardVersionBySourceKey, hubRowList });
		});
	});
};

const meaningRowOf = (graphNames) => (pageRow) => {
	const nodePropertyRowList = graphNames.meaning.nodePropertyRowList;
	const nodePropertyValueByName = {};
	nodePropertyRowList.forEach((oneRow, columnIndex) => {
		nodePropertyValueByName[oneRow.carrier.propertyName] = pageRow[1 + columnIndex];
	});
	const afterPropertyIndex = 1 + nodePropertyRowList.length;
	return {
		stableId: pageRow[0],
		nodePropertyValueByName,
		sampleOrderText: pageRow[afterPropertyIndex],
		inHubList: pageRow[afterPropertyIndex + 1].filter((oneHub) => oneHub[0] !== null).map((oneHub) => {
			const partValueByName = {};
			graphNames.hub.partNameList.forEach((partName, partIndex) => {
				partValueByName[partName] = oneHub[partIndex];
			});
			return partValueByName;
		}),
		outEdgeList: pageRow[afterPropertyIndex + 2].filter((oneEdge) => oneEdge[0] !== null).map((oneEdge) => ({ edgeType: oneEdge[0], targetNode: nodeOf(oneEdge.slice(1)) })),
	};
};

const claimRowOf = (graphNames) => (pageRow) => {
	const edgePropertyByName = {};
	graphNames.claimPropertyNameList.forEach((propertyName, propertyIndex) => {
		if (pageRow[4][propertyIndex] !== null) {
			edgePropertyByName[propertyName] = pageRow[4][propertyIndex];
		}
	});
	return {
		assertionId: pageRow[0],
		edgeType: pageRow[1],
		startNode: nodeOf(pageRow[2]),
		endNode: { ...nodeOf(pageRow[3]), isMeaning: pageRow[3][3] === true },
		edgePropertyByName,
		judgedSubjectNode: pageRow[5][0] === null ? null : nodeOf(pageRow[5]),
	};
};

const elementRowOf = (graphNames) => (pageRow) => {
	const literalValueByPropertyName = {};
	graphNames.element.literalRowList.forEach((oneRow, columnIndex) => {
		literalValueByPropertyName[oneRow.carrier.propertyName] = pageRow[4 + columnIndex];
	});
	return { ...nodeOf(pageRow.slice(1)), literalValueByPropertyName };
};

const graphClueRowOf = (graphNames) => (answerRow) => {
	const partValueByName = {};
	graphNames.clue.partNameList.forEach((partName, partIndex) => {
		partValueByName[partName] = answerRow[partIndex];
	});
	const literalValueByPropertyName = {};
	graphNames.clue.nodePropertyRowList.forEach((oneRow, columnIndex) => {
		literalValueByPropertyName[oneRow.carrier.propertyName] = answerRow[graphNames.clue.partNameList.length + columnIndex];
	});
	return { partValueByName, literalValueByPropertyName };
};

// each family's reader, as data: a paged statement and its row maker, or a reader of its own
const pagedFamilyByName = {
	meaning: { statementName: 'meaningPage', rowMaker: meaningRowOf },
	claim: { statementName: 'claimPage', rowMaker: claimRowOf },
	allElement: { statementName: 'allElementPage', rowMaker: elementRowOf },
	namedElement: { statementName: 'namedElementPage', rowMaker: elementRowOf, extraArgumentsOf: ({ graphNames, graphFacts }) => [graphNames.namedElement.edgeTypeTemplateList.reduce((soFar, edgeTypeTemplate) => soFar.concat(graphFacts.hubRowList.map((hubPartValueByName) => Object.keys(graphNames.placeholderByName).reduce((typeSoFar, placeholderText) => typeSoFar.split(placeholderText).join(hubPartValueByName[graphNames.placeholderByName[placeholderText].propertyName]), edgeTypeTemplate))), [])] },
};

const readRowFamily = ({ familyName, graphStatements, graphNames, graphFacts, queryFunction, pageRowLimit, identitySampleSize, meaningRowList } = {}, callback) => {
	if (!Number.isInteger(pageRowLimit) || pageRowLimit < 1 || pageRowLimit > PAGE_ROW_LIMIT_MAXIMUM) {
		return callback(`graph-view REFUSED: pageRowLimit must be a whole number from 1 to ${PAGE_ROW_LIMIT_MAXIMUM}; there is no default`);
	}
	const paged = pagedFamilyByName[familyName];
	if (paged !== undefined) {
		const extraArgumentList = paged.extraArgumentsOf ? paged.extraArgumentsOf({ graphNames, graphFacts }) : [];
		return pagedRowListOf({ queryFunction, pageRowLimit, statementForPage: (afterOrderText) => graphStatements.statementFor(paged.statementName, afterOrderText, pageRowLimit, ...extraArgumentList) }, (errorText, paging) => {
			if (errorText) {
				return callback(`${familyName}: ${errorText}`);
			}
			callback('', { rowList: paging.rowList.map(paged.rowMaker(graphNames)), pageCount: paging.pageCount });
		});
	}
	if (familyName === 'graphClue') {
		return askOnce({ queryFunction, statement: graphStatements.statementFor('graphClueList', pageRowLimit) }, (errorText, answerRowList) => {
			if (errorText) {
				return callback(`graphClue: ${errorText}`);
			}
			if (answerRowList.length >= pageRowLimit) {
				return callback(`graph-view REFUSED: the graph holds ${pageRowLimit} or more clues, the most one statement reads; a clue page is needed`);
			}
			callback('', { rowList: answerRowList.map(graphClueRowOf(graphNames)), pageCount: 1 });
		});
	}
	if (familyName === 'identitySampleMeaning') {
		if (!Number.isInteger(identitySampleSize) || identitySampleSize < 1 || !Array.isArray(meaningRowList)) {
			return callback('graph-view REFUSED: the identity sample needs identitySampleSize (a whole number; no default) and the meaning rows');
		}
		return askOnce({ queryFunction, statement: graphStatements.statementFor('identitySampleMemberList', identitySampleSize) }, (errorText, answerRowList) => {
			if (errorText) {
				return callback(`identitySampleMeaning: ${errorText}`);
			}
			const memberSet = new Set(answerRowList[0][0]);
			callback('', { rowList: meaningRowList.filter((oneRow) => memberSet.has(oneRow.stableId)), pageCount: 1, sampleMemberCount: memberSet.size });
		});
	}
	if (familyName === 'hub') {
		return callback('', { rowList: graphFacts.hubRowList, pageCount: 0 });
	}
	callback(`graph-view REFUSED: no row family named ${JSON.stringify(familyName)}`);
};

module.exports = { readGraphFacts, readRowFamily, PAGE_ROW_LIMIT_MAXIMUM };
