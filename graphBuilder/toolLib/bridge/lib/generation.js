'use strict';

// Which way of making links this is. methodNumber is raised by hand when the way changes, so that
// decisions made in two ways can be told apart.

const { sha256, writeCompactText } = require('./compactText');

const methodNumber = 1;
const frameworkGeneration = 'bridgeFramework-v1';
const pluginVersion = '1.0.0';

const describeGeneration = ({ pairing, rendererVersion }) => {
	const { pairingName } = pairing;
	const declarationDigest = sha256(writeCompactText(pairing));
	const declaredBridge = `${pairingName}@${pluginVersion}+${declarationDigest.slice(0, 12)}`;
	return {
		frameworkGeneration,
		frameworkFingerprint: sha256(`graphBuilder bridge method ${methodNumber}`),
		pluginVersion,
		declarationDigest,
		generation: `${frameworkGeneration}:${declaredBridge}:${rendererVersion}`,
	};
};

module.exports = { describeGeneration };
