'use strict';

// Which members require a block that isn't listed: one whose place is empty, or one whose place has another
// block. Both are only information. requiredSubjectTable has { blockType, subject } of every required block.

const { findPlace } = require('./findPlace');

const findIncomplete = ({ memberList, requiredSubjectTable }) => {
	const missingBaseList = [];
	const changedBaseList = [];
	const listedRefIds = new Set(memberList.map(({ schemaBlockRefId }) => schemaBlockRefId));
	const memberByPlace = new Map(memberList.map((oneMember) => [findPlace(oneMember).place, oneMember]));

	memberList.forEach(({ schemaBlockRefId, subject, requiredSchemaBlockRefIdList }) => {
		(requiredSchemaBlockRefIdList || [])
			.filter((requiredRefId) => !listedRefIds.has(requiredRefId))
			.forEach((requiredRefId) => {
				const required = requiredSubjectTable[requiredRefId];
				const present = memberByPlace.get(findPlace(required).place);
				const incomplete = { schemaBlockRefId, subject, requiredSubject: required.subject };
				if (present) {
					changedBaseList.push({ ...incomplete, presentSubject: present.subject });
				} else {
					missingBaseList.push(incomplete);
				}
			});
	});

	return { missingBaseList, changedBaseList };
};

module.exports = { findIncomplete };
