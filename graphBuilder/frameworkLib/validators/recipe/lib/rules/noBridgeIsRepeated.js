'use strict';

const rule = ({ structure: { bridgeList } }) => {
	const isSamePair = (first, second) =>
		['source', 'target', 'discriminator'].every((fieldName) => first[fieldName] === second[fieldName]);
	return bridgeList
		.filter((pair, index) => bridgeList.findIndex((otherPair) => isSamePair(pair, otherPair)) !== index)
		.map(({ source, target }) => ({ detail: `It is ${source} to ${target}.`, where: 'bridgeList' }));
};

module.exports = rule;
