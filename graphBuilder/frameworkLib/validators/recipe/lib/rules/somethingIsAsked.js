'use strict';

const rule = ({ structure: { standardList, bridgeList } }) =>
	standardList.length + bridgeList.length > 0 ? [] : [{}];

module.exports = rule;
