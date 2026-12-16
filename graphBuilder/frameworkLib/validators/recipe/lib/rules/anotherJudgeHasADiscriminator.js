'use strict';

const rule = ({ structure: { bridgeList } }) =>
	bridgeList
		.filter(
			({ judgeName, questionFormName, discriminator }) =>
				Boolean(judgeName || questionFormName) !== Boolean(discriminator),
		)
		.map(({ source, target }) => ({ detail: `It is ${source} to ${target}.`, where: 'bridgeList' }));

module.exports = rule;
