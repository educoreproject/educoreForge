'use strict';

const rule = ({ structure: { manifestId, basedOnManifestId } }) =>
	manifestId === basedOnManifestId ? [{ where: 'basedOnManifestId' }] : [];

module.exports = rule;
