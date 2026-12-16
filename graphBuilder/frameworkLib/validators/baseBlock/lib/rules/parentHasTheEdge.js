'use strict';

// Whose a node is stands twice: in its parentId, and as the edge from its parent. The two must agree.
// A child of the root may lack the edge. rootReachesEveryNode then asks that something else leads to it.

const rule = ({ settings, report }) => {
	const { rootLabel, exemptLabelList } = settings;
	const rootIds = new Set();
	const nodeIds = new Set();
	const childById = new Map();

	const checkNode = ({ line, where }) => {
		const { stableId, labels, properties } = line;
		nodeIds.add(stableId);
		if (labels.includes(rootLabel)) {
			rootIds.add(stableId);
			return;
		}
		if (!labels.some((label) => exemptLabelList.includes(label))) {
			childById.set(stableId, { parentId: properties.parentId?.[0], where, edgeCount: 0 });
		}
	};

	const checkEdge = ({ line }) => {
		const child = childById.get(line.toRef.id);
		if (child?.parentId === line.fromRef.id) {
			child.edgeCount += 1;
		}
	};

	const checkByKind = { node: checkNode, edge: checkEdge };
	const checkLine = ({ line, where }) => checkByKind[line.kind]?.({ line, where });

	const findFault = ({ parentId, edgeCount }) => {
		if (parentId === undefined) {
			return 'It has no parentId.';
		}
		if (!nodeIds.has(parentId)) {
			return `Its parent ${parentId} is not here.`;
		}
		const isRight = edgeCount === 1 || (edgeCount === 0 && rootIds.has(parentId));
		return isRight ? '' : `There are ${edgeCount} edges from its parent ${parentId}.`;
	};

	const finishBlock = () =>
		childById.forEach((child) => {
			const detail = findFault(child);
			if (detail) {
				report({ detail, where: child.where });
			}
		});

	return { checkLine, finishBlock };
};

module.exports = rule;
