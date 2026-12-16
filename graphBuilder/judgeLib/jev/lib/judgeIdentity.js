'use strict';

// The judge's part of a saved answer's address. It holds a hash of every setting that could change
// an answer, so an answer given under other settings is never taken for one of these.

const { createHash } = require('crypto');

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const toPairList = (settingByName) =>
	Object.entries(settingByName).map(([name, setting]) => [
		name,
		isPlainObject(setting) ? toPairList(setting) : setting,
	]);

const sortNames = (value) =>
	isPlainObject(value)
		? Object.fromEntries(
				Object.keys(value)
					.sort()
					.map((name) => [name, sortNames(value[name])]),
			)
		: value;

const writeJudgeKind = ({ settings, questionFormName }) => {
	const { identity, identityPairAddedByQuestionForm } = settings;
	const addedPair = identityPairAddedByQuestionForm[questionFormName];
	const pairList = [...toPairList(identity), ...(addedPair ? [addedPair] : [])];
	const shortHash = sha256(JSON.stringify(pairList)).slice(0, 12);
	return `${settings.judgeName}:${identity.wireModel}:${identity.requestForm}:cfg-${shortHash}`;
};

const describeIdentity = ({ settings, questionFormName, candidateNoun }) => {
	const judgeKind = writeJudgeKind({ settings, questionFormName });
	const judgeSettings = {
		...settings.judgeSettings,
		judgeToolSchemaSha256:
			settings.judgeToolSchemaSha256ByCandidateNoun[candidateNoun] || sha256(`${candidateNoun}`),
	};
	const settingsHash = sha256(JSON.stringify(sortNames(judgeSettings)));
	return { judgeKind, judgeSettings, model: `${judgeKind}#judgeConfig:${settingsHash}` };
};

module.exports = { describeIdentity, writeJudgeKind };
