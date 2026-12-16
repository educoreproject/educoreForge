'use strict';

const { manifestIdFor } = require('../manifestId');

const rule = ({ structure: { manifestId, memberList } }) => {
	const membersGive = manifestIdFor({ memberList });
	return membersGive === manifestId ? [] : [{ detail: `They give ${membersGive}.`, where: 'manifestId' }];
};

module.exports = rule;
