'use strict';

const digestLength = 12;

const rule = ({ structure: { header } }) => {
	const { frameworkGeneration, bridgeName, pluginVersion, declarationDigest, rendererVersion, generation } = header;
	const shortDigest = declarationDigest.slice(0, digestLength);
	const rightText = `${frameworkGeneration}:${bridgeName}@${pluginVersion}+${shortDigest}:${rendererVersion}`;
	return generation === rightText ? [] : [{ detail: `They give ${rightText}.`, where: 'header.generation' }];
};

module.exports = rule;
