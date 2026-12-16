'use strict';

const rule = ({ structure: { memberList } }) =>
	memberList
		.filter(({ position }, index) => position !== index)
		.map(({ subject, position }) => ({ detail: `${subject} has position ${position}.`, where: `position ${position}` }));

module.exports = rule;
