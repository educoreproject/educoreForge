'use strict';

const rule = ({ settings, report }) => {
	const ownedIdsByEdgeType = new Map(settings.ownerEdgeTypeList.map((edgeType) => [edgeType, new Set()]));

	const checkLine = ({ line, where }) => {
		const ownedIds = line.kind === 'edge' && ownedIdsByEdgeType.get(line.type);
		if (!ownedIds) {
			return;
		}
		if (ownedIds.has(line.toRef.id)) {
			report({ detail: `${line.toRef.id} has another ${line.type} already.`, where });
		}
		ownedIds.add(line.toRef.id);
	};

	return { checkLine };
};

module.exports = rule;
