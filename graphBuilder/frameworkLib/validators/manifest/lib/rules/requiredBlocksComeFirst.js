'use strict';

// A required block that isn't listed is no fault here. A member without a list of required blocks
// is an old one, of which nobody knows what it requires.

const rule = ({ structure: { memberList } }) => {
	const memberByRefId = new Map(memberList.map((member) => [member.schemaBlockRefId, member]));

	return memberList.flatMap(({ subject, position, requiredSchemaBlockRefIdList = [] }) =>
		requiredSchemaBlockRefIdList
			.map((schemaBlockRefId) => memberByRefId.get(schemaBlockRefId))
			.filter((requiredMember) => requiredMember && requiredMember.position > position)
			.map((requiredMember) => ({
				detail: `${subject} comes before ${requiredMember.subject}.`,
				where: `position ${position}`,
			})),
	);
};

module.exports = rule;
