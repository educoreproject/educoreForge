'use strict';

const rule = ({ structure: { memberList } }) => {
	const seenRefIds = new Set();
	return memberList
		.filter(({ schemaBlockRefId }) => seenRefIds.has(schemaBlockRefId) || !seenRefIds.add(schemaBlockRefId))
		.map(({ schemaBlockRefId, position }) => ({ detail: `It is ${schemaBlockRefId}.`, where: `position ${position}` }));
};

module.exports = rule;
