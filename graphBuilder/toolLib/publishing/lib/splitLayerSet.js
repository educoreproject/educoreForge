'use strict';

// A mapping set split into one block per (standard, hub) pair, as the old publishLayer.js did, byte for byte:
// each block is the set's '#' lines, its column line and that pair's rows in the set's order, and the blocks
// are ordered by pair key. A row's pair comes from its own source columns, or the set's header when it has
// none, read through the layer's standard and hub lists. A row with a source the layer does not list is refused.
//
//     splitLayerSet({ setText, parsed, layer: { layerKey, standardList, hubList }, producerKind })
//         gives { error, pairBlockList: [{ pairKey, frozenText, rowCount }] }

const { layer: layerRules, decisionBlockProducerKindSeparator } = require('../publishingRules.json');

const isFilledText = (candidate) => typeof candidate === 'string' && candidate.length > 0;

const splitLayerSet = ({ setText, parsed, layer, producerKind }) => {
	const lineList = setText.split('\n');
	const headerLineList = lineList.filter((lineText) => lineText.startsWith('#'));
	const bodyLineList = lineList.filter((lineText) => !lineText.startsWith('#') && lineText.length > 0);
	const [columnLine, ...rowLineList] = bodyLineList;
	const standardBySourceIri = Object.fromEntries(layer.standardList.map((standard) => [standard.sourceIri, standard]));
	const hubBySourceIri = Object.fromEntries(layer.hubList.map((hub) => [hub.sourceIri, hub]));
	const rowLineListByPairKey = new Map();
	for (let rowIndex = 0; rowIndex < parsed.rowList.length; rowIndex += 1) {
		const setRow = parsed.rowList[rowIndex];
		const slotByName = Object.fromEntries(
			layerRules.pairSlotNameList.map((slotName) => [slotName, isFilledText(setRow[slotName]) ? setRow[slotName] : parsed.headerScalarOf(slotName)]),
		);
		const absentSlotName = layerRules.pairSlotNameList.find((slotName) => !isFilledText(slotByName[slotName]));
		if (absentSlotName) {
			return { error: `row ${rowIndex + 1} (${setRow.subject_id}) has no ${absentSlotName}, as a column or in the header` };
		}
		const standard = standardBySourceIri[slotByName.subject_source];
		const hub = hubBySourceIri[slotByName.object_source];
		if (!standard || !hub) {
			const unlisted = standard ? `object_source ${slotByName.object_source}` : `subject_source ${slotByName.subject_source}`;
			return { error: `row ${rowIndex + 1} (${setRow.subject_id}): ${unlisted} is not listed by layer '${layer.layerKey}'` };
		}
		const pairKey = [
			`${hub.hubKey}@${slotByName.object_source_version}`,
			`${standard.standardKey}@${slotByName.subject_source_version}`,
			`${layerRules.memberProducerStart}${layer.layerKey}`,
			producerKind,
		].join(decisionBlockProducerKindSeparator);
		if (!rowLineListByPairKey.has(pairKey)) {
			rowLineListByPairKey.set(pairKey, []);
		}
		rowLineListByPairKey.get(pairKey).push(rowLineList[rowIndex]);
	}
	const pairBlockList = [...rowLineListByPairKey.keys()].sort().map((pairKey) => {
		const pairRowLineList = rowLineListByPairKey.get(pairKey);
		return { pairKey, rowCount: pairRowLineList.length, frozenText: `${headerLineList.join('\n')}\n${columnLine}\n${pairRowLineList.join('\n')}\n` };
	});
	return { error: '', pairBlockList };
};

module.exports = { splitLayerSet };
