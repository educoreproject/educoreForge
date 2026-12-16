'use strict';

// The sentence a manifest has for each of its blocks. Replay reads meaning from it, so every
// character counts.

const { getBlockKind } = require('./validators/lib/blockKinds');

const endingBySubjectForm = {
	base: ({ recipeName }) => `, forged by recipe '${recipeName}'`,

	layer: ({ recipeName, header: { standardKey, layerKey, layerVersion } }) =>
		` (layer '${layerKey}' version ${layerVersion} of ${standardKey}), forged by recipe '${recipeName}'`,

	relationship: ({ recipeName, bridgeName }) => `, bridged by bridge '${bridgeName}' from recipe '${recipeName}'`,
};

// memberSentence({ blockType, subject, recipeName, header, bridgeName })
// header is the block's own, and only a layer needs it. bridgeName is for a relationship.
const memberSentence = ({ blockType, subject, ...others }) => {
	const { subjectForm } = getBlockKind({ blockType });
	return `${blockType} schema block for ${subject}${endingBySubjectForm[subjectForm](others)}`;
};

module.exports = { memberSentence };
