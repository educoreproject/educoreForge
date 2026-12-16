'use strict';

// A block's place: its subject with the versions taken out. A new release of a standard has the place of
// the old one.

const { blockKindList, getBlockKind } = require('../../../frameworkLib/validators/lib/blockKinds');

// --------------------------------------------------
// HOW EACH FORM OF SUBJECT IS READ

const producerBySuffix = {};
blockKindList.forEach(({ specification }) => {
	const { producerRuleTable = {} } = specification;
	Object.keys(producerRuleTable).forEach((producer) => {
		producerBySuffix[producerRuleTable[producer].subjectSuffix] = producer;
	});
});
const suffixText = Object.keys(producerBySuffix).join('|');

// the standard's key always ends at the @. A version can hold an underscore
const readerBySubjectForm = {
	base: { pattern: /^([^@]+)@.+_base$/, makePartList: ([standardKey]) => [standardKey] },
	layer: { pattern: /^([^@]+)@.+_layer_([^@]+)@.+$/, makePartList: ([standardKey, layerKey]) => [standardKey, layerKey] },
	relationship: {
		pattern: new RegExp(`^([^@]+)@.+_rel_([^@]+)@.+(${suffixText})(?:~(.+))?$`),
		makePartList: ([pairA, pairB, suffix, discriminator]) => [pairA, pairB, producerBySuffix[suffix], discriminator || ''],
	},
};

// --------------------------------------------------
// FIND IT

// standardKey is the first part: the standard itself, for a base or a layer
const findPlace = ({ blockType, subject }) => {
	const { pattern, makePartList } = readerBySubjectForm[getBlockKind({ blockType }).subjectForm];
	const found = subject.match(pattern);
	if (!found) {
		return { problem: `the subject ${subject} is not one that a ${blockType} block has` };
	}
	const partList = makePartList(found.slice(1));
	return { place: [blockType, ...partList].join(', '), standardKey: partList[0] };
};

module.exports = { findPlace };
