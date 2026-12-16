'use strict';

// { blockType, subject } of every block that some member requires, whether it is listed or not

const readRequiredSubjects = ({ stores, memberList }, callback) => {
	const requiredRefIds = new Set(memberList.flatMap((oneMember) => oneMember.requiredSchemaBlockRefIdList || []));

	stores.getBlockRowList({ schemaBlockRefIdList: [...requiredRefIds] }, (err, rowList) => {
		if (err) {
			callback(err);
			return;
		}
		const pairList = rowList.map(({ schemaBlockRefId, blockType, subject }) => [schemaBlockRefId, { blockType, subject }]);
		callback('', Object.fromEntries(pairList));
	});
};

module.exports = { readRequiredSubjects };
