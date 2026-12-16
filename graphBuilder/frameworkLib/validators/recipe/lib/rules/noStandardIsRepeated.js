'use strict';

const rule = ({ structure: { standardList } }) =>
	standardList
		.filter((standardKey, index) => standardList.indexOf(standardKey) !== index)
		.map((standardKey) => ({ detail: `It is ${standardKey}.`, where: 'standardList' }));

module.exports = rule;
