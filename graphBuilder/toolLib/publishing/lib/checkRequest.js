'use strict';

// What a person gives to publish, or to change a published manifest's status, checked before anything is
// opened. Nothing is assumed: the status is always named, and a note is either absent or says something.

const rules = require('../publishingRules.json');

const isFilledText = (candidate) => typeof candidate === 'string' && candidate.length > 0;

const checkStatusAndNote = ({ registrationStatus, note, dryRun }) => {
	if (dryRun !== undefined && typeof dryRun !== 'boolean') {
		return `dryRun ${JSON.stringify(dryRun)} must be left out, or be true or false`;
	}
	if (!rules.registrationStatusList.includes(registrationStatus)) {
		return `the status ${JSON.stringify(registrationStatus)} is not one of ${rules.registrationStatusList.join(', ')}`;
	}
	if (note !== undefined && !isFilledText(note)) {
		return `the note ${JSON.stringify(note)} must be left out, or say something`;
	}
	return '';
};

const checkPublishRequest = ({ manifestId, publicLabel, registrationStatus, note, dryRun }) => {
	if (!isFilledText(manifestId)) {
		return 'no manifest was named';
	}
	const isLabel = isFilledText(publicLabel) && new RegExp(rules.publicLabelPattern).test(publicLabel);
	if (!isLabel || rules.reservedPublicLabelList.includes(publicLabel)) {
		return `the label ${JSON.stringify(publicLabel)} must match ${rules.publicLabelPattern} and is never ${rules.reservedPublicLabelList.join(' or ')}: it becomes part of a public address`;
	}
	return checkStatusAndNote({ registrationStatus, note, dryRun });
};

const checkStatusRequest = ({ manifestId, registrationStatus, note, dryRun }) =>
	isFilledText(manifestId) ? checkStatusAndNote({ registrationStatus, note, dryRun }) : 'no manifest was named';

// A person's mapping set: the layer's name and the version's tag become parts of public addresses.
const checkLayerRequest = ({ layerName, versionTag, sssomFilePath, layerDeclarationFilePath, dryRun }) => {
	if (!isFilledText(layerName) || !new RegExp(rules.layer.layerNamePattern).test(layerName)) {
		return `the layer name ${JSON.stringify(layerName)} must match ${rules.layer.layerNamePattern}`;
	}
	if (!isFilledText(versionTag) || !new RegExp(rules.layer.versionTagPattern).test(versionTag)) {
		return `the version tag ${JSON.stringify(versionTag)} must match ${rules.layer.versionTagPattern}`;
	}
	if (!isFilledText(sssomFilePath)) {
		return 'no mapping set file was named';
	}
	if (layerDeclarationFilePath !== undefined && !isFilledText(layerDeclarationFilePath)) {
		return `the layer declaration file ${JSON.stringify(layerDeclarationFilePath)} must be left out, or be named`;
	}
	return dryRun !== undefined && typeof dryRun !== 'boolean' ? `dryRun ${JSON.stringify(dryRun)} must be left out, or be true or false` : '';
};

module.exports = { checkPublishRequest, checkStatusRequest, checkLayerRequest };
