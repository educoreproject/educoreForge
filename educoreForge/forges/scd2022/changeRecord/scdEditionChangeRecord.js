'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdEditionChangeRecord.js — the change record between the two SCD editions (odite P1c, ruling R7; SURVEY-P1c §5): the instrument
// that makes identity rule 1 more than prose. PURE: it reads two forge outputs (the 2022 edition, the older; the working draft, the
// newer) and the pairing file, and returns one row per pair or leftover. It names both editions, so it lives in the 2022 bundle; NOT
// in bridges/ beside the pairing (as SURVEY-P1c §5 planned), because pluginRegistry refuses any non-plugin file under bridges/
// (D-S8). A generic form in lib/ is a later step.
//
//   kept-same     paired, and every compared property is equal
//   kept-changed  paired, and each changed property is listed with its older and newer text
//   added         in the newer edition only
//   removed       in the older edition only
//   iriMoved      rule 1: the stableId kept and the termIri changed (cannot occur between these editions, since 2022 states no IRI;
//                 it is reachable, and the test drives it with a twin)
// Every row carries pairBasis 'classAlias' (identity rule 2: a pair is the same class and alias). The compared properties are exactly
// the pairing file's columnCorrespondenceList (the 2022 Range is compared with the draft's Range Includes there). A property neither
// compared nor declared not-compared is reported ONCE as a grammar difference, by name, side and node count, never as a changed row.

const PAIR_BASIS = 'classAlias';
const STATUS = Object.freeze({ KEPT_SAME: 'kept-same', KEPT_CHANGED: 'kept-changed', ADDED: 'added', REMOVED: 'removed', IRI_MOVED: 'iriMoved' });
const ROOT_ROLE = 'DmeStandardRoot';
const IRI_PROPERTY_NAME = 'termIri';

// changeRecordOf — { olderForgeResult, newerForgeResult, editionPairing } -> { rowList, countByStatus, grammarDifferenceList } | { problemText }
const changeRecordOf = ({ olderForgeResult, newerForgeResult, editionPairing }) => {
	const correspondenceList = editionPairing.columnCorrespondenceList;
	const notComparedNameSet = new Set(editionPairing.notComparedPropertyNameList.map((oneEntry) => oneEntry.propertyName));
	const olderComparedNameSet = new Set(correspondenceList.map((oneEntry) => oneEntry.editionPropertyName));
	const newerComparedNameSet = new Set(correspondenceList.map((oneEntry) => oneEntry.draftPropertyName));
	const sourceNodesOf = (forgeResult) => forgeResult.nodes.filter((oneNode) => oneNode.role !== ROOT_ROLE);
	const olderNodeList = sourceNodesOf(olderForgeResult);
	const newerNodeList = sourceNodesOf(newerForgeResult);
	const strayOlderNode = olderNodeList.find((oneNode) => !oneNode.stableId.startsWith(editionPairing.subjectStableIdPrefix));
	if (strayOlderNode !== undefined) {
		return { problemText: `${moduleName}: older node '${strayOlderNode.stableId}' is outside the pairing's subject prefix '${editionPairing.subjectStableIdPrefix}'` };
	}
	const strayNewerNode = newerNodeList.find((oneNode) => !oneNode.stableId.startsWith(editionPairing.rawTargetPrefix));
	if (strayNewerNode !== undefined) {
		return { problemText: `${moduleName}: newer node '${strayNewerNode.stableId}' is outside the pairing's target prefix '${editionPairing.rawTargetPrefix}'` };
	}
	const newerNodeByStableId = newerNodeList.reduce((byStableId, oneNode) => ({ ...byStableId, [oneNode.stableId]: oneNode }), {});
	const pairedNewerStableIdSet = new Set();
	const rowList = [];

	olderNodeList.forEach((olderNode) => {
		const newerStableId = `${editionPairing.rawTargetPrefix}${olderNode.stableId.slice(editionPairing.subjectStableIdPrefix.length)}`;
		const newerNode = newerNodeByStableId[newerStableId];
		if (newerNode === undefined) {
			rowList.push({ status: STATUS.REMOVED, pairBasis: PAIR_BASIS, role: olderNode.role, olderStableId: olderNode.stableId, newerStableId: null, changeList: [] });
			return;
		}
		pairedNewerStableIdSet.add(newerStableId);
		const olderIri = olderNode.properties[IRI_PROPERTY_NAME];
		const newerIri = newerNode.properties[IRI_PROPERTY_NAME];
		if (olderIri !== undefined && newerIri !== undefined && olderIri !== newerIri) {
			rowList.push({ status: STATUS.IRI_MOVED, pairBasis: PAIR_BASIS, role: olderNode.role, olderStableId: olderNode.stableId, newerStableId, changeList: [{ olderPropertyName: IRI_PROPERTY_NAME, newerPropertyName: IRI_PROPERTY_NAME, olderText: olderIri, newerText: newerIri }] });
			return;
		}
		const changeList = correspondenceList
			.filter((oneEntry) => olderNode.properties[oneEntry.editionPropertyName] !== undefined || newerNode.properties[oneEntry.draftPropertyName] !== undefined)
			.filter((oneEntry) => olderNode.properties[oneEntry.editionPropertyName] !== newerNode.properties[oneEntry.draftPropertyName])
			.map((oneEntry) => ({ olderPropertyName: oneEntry.editionPropertyName, newerPropertyName: oneEntry.draftPropertyName, olderText: olderNode.properties[oneEntry.editionPropertyName], newerText: newerNode.properties[oneEntry.draftPropertyName] }));
		rowList.push({ status: changeList.length === 0 ? STATUS.KEPT_SAME : STATUS.KEPT_CHANGED, pairBasis: PAIR_BASIS, role: olderNode.role, olderStableId: olderNode.stableId, newerStableId, changeList });
	});
	newerNodeList.filter((newerNode) => !pairedNewerStableIdSet.has(newerNode.stableId))
		.forEach((newerNode) => rowList.push({ status: STATUS.ADDED, pairBasis: PAIR_BASIS, role: newerNode.role, olderStableId: null, newerStableId: newerNode.stableId, changeList: [] }));

	// grammar differences: a property one side carries that is neither compared nor declared not-compared, once per (side, name)
	const grammarCountOf = ({ nodeList, comparedNameSet }) => nodeList.reduce((countByName, oneNode) => Object.keys(oneNode.properties)
		.filter((propertyName) => !comparedNameSet.has(propertyName) && !notComparedNameSet.has(propertyName))
		.reduce((soFar, propertyName) => ({ ...soFar, [propertyName]: (soFar[propertyName] || 0) + 1 }), countByName), {});
	const olderGrammar = grammarCountOf({ nodeList: olderNodeList, comparedNameSet: olderComparedNameSet });
	const newerGrammar = grammarCountOf({ nodeList: newerNodeList, comparedNameSet: newerComparedNameSet });
	const grammarDifferenceList = Object.keys(olderGrammar).sort().map((propertyName) => ({ side: 'older', propertyName, nodeCount: olderGrammar[propertyName] }))
		.concat(Object.keys(newerGrammar).sort().map((propertyName) => ({ side: 'newer', propertyName, nodeCount: newerGrammar[propertyName] })));

	const countByStatus = Object.values(STATUS).reduce((byStatus, oneStatus) => ({ ...byStatus, [oneStatus]: rowList.filter((oneRow) => oneRow.status === oneStatus).length }), {});
	return { rowList, countByStatus, grammarDifferenceList };
};

module.exports = { changeRecordOf, STATUS, PAIR_BASIS, moduleName };
