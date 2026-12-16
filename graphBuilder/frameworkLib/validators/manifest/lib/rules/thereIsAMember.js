'use strict';

const rule = ({ structure: { memberList } }) => (memberList.length > 0 ? [] : [{ where: 'memberList' }]);

module.exports = rule;
