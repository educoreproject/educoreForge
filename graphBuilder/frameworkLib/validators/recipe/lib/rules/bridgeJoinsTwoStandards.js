'use strict';

const rule = ({ structure: { bridgeList } }) =>
	bridgeList
		.filter(({ source, target }) => source === target)
		.map(({ source }) => ({ detail: `This one joins ${source} to itself.`, where: 'bridgeList' }));

module.exports = rule;
