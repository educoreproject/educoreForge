'use strict';

const { getBlockKind } = require('../../../lib/blockKinds');

const isBaseOf = ({ member: { blockType, subject }, standardKey }) =>
	getBlockKind({ blockType }).subjectForm === 'base' && subject.startsWith(`${standardKey}@`);

const rule = ({ structure: { memberList }, specification: { firstMemberRuleList } }) =>
	firstMemberRuleList.flatMap(({ standardKey, reason }) =>
		memberList
			.filter((member) => isBaseOf({ member, standardKey }) && member.position !== 0)
			.map(({ subject, position }) => ({ detail: `It is ${subject}. ${reason}`, where: `position ${position}` })),
	);

module.exports = rule;
