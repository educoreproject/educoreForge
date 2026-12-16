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

module.exports = { checkPublishRequest, checkStatusRequest };
