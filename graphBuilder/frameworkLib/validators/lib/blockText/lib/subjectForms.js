'use strict';

// How each kind of block gets its readable name and its version from its header.
// The kind's row in blockKinds.json says which form it uses.

const { getBlockKind } = require('../../blockKinds');

const versionInSubject = (version) => version.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const standardInSubject = (standardKey, version) => `${standardKey}@${versionInSubject(version)}`;

const base = ({ header }) => ({
	subject: `${standardInSubject(header.standardKey, header.version)}_base`,
	version: header.version,
});

const layer = ({ header }) => ({
	subject: `${standardInSubject(header.standardKey, header.version)}_layer_${standardInSubject(header.layerKey, header.layerVersion)}`,
	version: header.version,
});

const relationship = ({ header, specification }) => {
	const { pairA, pairAVersion, pairB, pairBVersion, producer, discriminator } = header;
	const { subjectSuffix } = specification.producerRuleTable[producer];
	const pairText = `${standardInSubject(pairA, pairAVersion)}_rel_${standardInSubject(pairB, pairBVersion)}`;
	return {
		subject: `${pairText}${subjectSuffix}${discriminator ? `~${discriminator}` : ''}`,
		version: pairAVersion,
	};
};

const subjectForms = { base, layer, relationship };

const nameBlock = ({ header }) => {
	const { subjectForm, specification } = getBlockKind({ blockType: header.blockType });
	return subjectForms[subjectForm]({ header, specification });
};

module.exports = { nameBlock };
