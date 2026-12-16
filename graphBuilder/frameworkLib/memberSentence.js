'use strict';

// The sentence a manifest has for each of its blocks. Replay reads meaning from it, so every
// character counts.

const sentenceByBlockType = {
	standardBase: ({ subject, recipeName }) =>
		`standardBase schema block for ${subject}, forged by recipe '${recipeName}'`,

	layer: ({ subject, recipeName, header: { standardKey, layerKey, layerVersion } }) =>
		`layer schema block for ${subject} (layer '${layerKey}' version ${layerVersion} of ${standardKey}), forged by recipe '${recipeName}'`,

	relationship: ({ subject, recipeName, bridgeName }) =>
		`relationship schema block for ${subject}, bridged by bridge '${bridgeName}' from recipe '${recipeName}'`,
};

// memberSentence({ blockType, subject, recipeName, header, bridgeName })
// header is the block's own and only a layer needs it; bridgeName is for a relationship.
const memberSentence = (member) => sentenceByBlockType[member.blockType](member);

module.exports = { memberSentence };
