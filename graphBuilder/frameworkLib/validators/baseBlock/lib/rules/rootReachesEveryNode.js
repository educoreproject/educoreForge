'use strict';

const rule = ({ settings, report }) => {
	const { rootLabel, exemptLabelList } = settings;
	const rootIdList = [];
	const whereById = new Map();
	const nextIdListById = new Map();

	const checkNode = ({ line, where }) => {
		if (line.labels.includes(rootLabel)) {
			rootIdList.push(line.stableId);
		}
		if (!line.labels.some((label) => exemptLabelList.includes(label))) {
			whereById.set(line.stableId, where);
		}
	};

	const checkEdge = ({ line }) => {
		const nextIdList = nextIdListById.get(line.fromRef.id);
		if (nextIdList) {
			nextIdList.push(line.toRef.id);
			return;
		}
		nextIdListById.set(line.fromRef.id, [line.toRef.id]);
	};

	const checkByKind = { node: checkNode, edge: checkEdge };
	const checkLine = ({ line, where }) => checkByKind[line.kind]?.({ line, where });

	const finishBlock = () => {
		if (rootIdList.length !== 1) {
			report({ detail: `There are ${rootIdList.length} nodes with the label ${rootLabel}, not one.` });
			return;
		}
		// A set that grows while it is walked: each ID is visited once, and adding one twice does nothing.
		const reachedIds = new Set(rootIdList);
		reachedIds.forEach((stableId) =>
			(nextIdListById.get(stableId) || []).forEach((nextId) => reachedIds.add(nextId)),
		);
		whereById.forEach((where, stableId) => {
			if (!reachedIds.has(stableId)) {
				report({ where });
			}
		});
	};

	return { checkLine, finishBlock };
};

module.exports = rule;
