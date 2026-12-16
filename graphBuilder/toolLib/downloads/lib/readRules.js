'use strict';

// The rules of the downloads, and the sha256 of the very bytes they were read from.
//
//     readRules({ rulesFilePath }, callback)  ->  callback(err, { rules, rulesFileSha256 })
//
// The sha256 is taken of the raw file, not of the parsed JSON, so that publishing and the educore project, hashing the
// same file, get the same number. A rule that names a standard nobody offers, a facet or kind nobody knows, or an
// agreement file without its sum is refused by name: a wrong rules file must never quietly hold back too little.

const crypto = require('crypto');
const fs = require('fs');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const requiredFieldNameList = [
	...['facetNameList', 'graphFacetKindList', 'offeredStandardList', 'licenceHoldList'],
	...['downloadRulingList', 'licenceNoticeList', 'snapshotCompanionFileNameList', 'snapshotExcludedPathList'],
];

const findFaults = (rules) => {
	const missingList = requiredFieldNameList.filter((fieldName) => !Array.isArray(rules[fieldName]));
	if (missingList.length) {
		return missingList.map((fieldName) => `${fieldName} is not a list`);
	}
	const { facetNameList, graphFacetKindList, offeredStandardList, licenceHoldList, downloadRulingList, licenceNoticeList } = rules;
	const offeredKeyList = offeredStandardList.map(({ standardKey }) => standardKey);
	const isOffered = (standardKey) => offeredKeyList.includes(standardKey);
	const twiceList = (keyList) => keyList.filter((standardKey, index) => keyList.indexOf(standardKey) !== index);

	return [
		...twiceList(offeredKeyList).map((standardKey) => `${standardKey} is offered twice`),
		...offeredStandardList.flatMap(({ standardKey, groupName, descriptionText, graphFacetKind, layerKeyList, subjectLabelPropertyName }) => [
			...(!standardKey || !groupName || !descriptionText ? [`an offered row lacks standardKey, groupName or descriptionText: ${standardKey}`] : []),
			...(subjectLabelPropertyName !== null && !(typeof subjectLabelPropertyName === 'string' && subjectLabelPropertyName.length > 0)
				? [`${standardKey} has no subjectLabelPropertyName (a property name, or null for a standard no layer maps from)`]
				: []),
			...(!graphFacetKindList.includes(graphFacetKind) ? [`${standardKey} has graphFacetKind '${graphFacetKind}'; the kinds are ${graphFacetKindList.join(', ')}`] : []),
			...(!Array.isArray(layerKeyList) ? [`${standardKey} has no layerKeyList`] : []),
		]),
		...twiceList(licenceHoldList.map(({ standardKey }) => standardKey)).map((standardKey) => `${standardKey} is held twice`),
		...licenceHoldList.flatMap(({ standardKey, facetList, unavailableReason, rulingText }) => [
			...(!isOffered(standardKey) ? [`the hold on ${standardKey} names a standard nobody offers`] : []),
			...(!Array.isArray(facetList) || facetList.length === 0 || facetList.some((facetName) => !facetNameList.includes(facetName))
				? [`the hold on ${standardKey} must name some of ${facetNameList.join(', ')}`]
				: []),
			...(!unavailableReason || !rulingText ? [`the hold on ${standardKey} lacks its reason or its ruling`] : []),
		]),
		...downloadRulingList
			.filter(({ standardKey, rulingText }) => !isOffered(standardKey) || !rulingText)
			.map(({ standardKey }) => `the ruling on ${standardKey} names a standard nobody offers, or says nothing`),
		...licenceNoticeList.flatMap(({ standardKey, licenceName, requiredNoticeTextList, agreementRelativePath, agreementSha256 }) => [
			...(!isOffered(standardKey) ? [`the notice for ${standardKey} names a standard nobody offers`] : []),
			...(!licenceName || !Array.isArray(requiredNoticeTextList) || !requiredNoticeTextList.length
				? [`the notice for ${standardKey} lacks its licence name or its notice text`]
				: []),
			...(agreementRelativePath && !/^[0-9a-f]{64}$/.test(agreementSha256) ? [`the agreement of ${standardKey} has no sha256`] : []),
		]),
	];
};

const readRules = ({ rulesFilePath }, callback) => {
	fs.readFile(rulesFilePath, (readError, rulesBuffer) => {
		if (readError) {
			callback(`${moduleName}: ${readError.message}`);
			return;
		}
		let rules;
		try {
			rules = JSON.parse(rulesBuffer.toString('utf8'));
		} catch (parseError) {
			callback(`${moduleName}: ${rulesFilePath} is not JSON: ${parseError.message}`);
			return;
		}
		const faultList = findFaults(rules);
		if (faultList.length) {
			callback(`${moduleName}: ${rulesFilePath}: ${faultList.join('; ')}`);
			return;
		}
		callback('', { rules, rulesFileSha256: crypto.createHash('sha256').update(rulesBuffer).digest('hex') });
	});
};

module.exports = { readRules };
