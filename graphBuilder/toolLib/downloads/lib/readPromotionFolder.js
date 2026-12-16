'use strict';

// What promotion left for a graph: its check file, and for each standard and layer the round trip's files.
//
//     readPromotionFolder({ promotionResultFolder, graphName }, callback)  ->  callback(err, { promotionCheck, folderPath })
//
// The downloads open no graph: this folder is all they know of it. So it must be a promotion that passed, by a program that
// writes the graph contract and the standards' families and versions, with a round trip for every standard; anything less
// is refused by name rather than offered as a download that says less than it seems to.

const fs = require('fs');
const path = require('path');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const checkFileName = 'promotionCheck.json';
const verdictFileName = 'roundTripVerdict.json';
const statementFileName = 'graphStatements.jsonl';
const graphNamePattern = /^[A-Za-z0-9_]+$/;

const findFaults = ({ promotionCheck, folderPath }) => {
	const { passed, graphContractSha256, standardList, roundTripList } = promotionCheck;
	if (!passed) {
		return ['its promotion did not pass'];
	}
	if (!graphContractSha256 || !Array.isArray(standardList)) {
		return ['its check file has no graphContractSha256 or standardList: it was written before promotion named them; promote the graph again'];
	}
	if (!Array.isArray(roundTripList) || roundTripList.length === 0) {
		return ['its promotion ran no round trip (a demo is checked for soundness alone); only a gold-kind promotion leaves what a download needs'];
	}
	const subjectKeyList = roundTripList.map(({ subjectKey }) => subjectKey);
	return [
		...standardList
			.filter(({ standardKey }) => !subjectKeyList.includes(standardKey))
			.map(({ standardKey }) => `${standardKey} has no round trip`),
		...subjectKeyList.flatMap((subjectKey) =>
			[verdictFileName, statementFileName]
				.filter((fileName) => !fs.existsSync(path.join(folderPath, 'roundTrip', subjectKey, fileName)))
				.map((fileName) => `roundTrip/${subjectKey}/${fileName} is missing`)
		),
	];
};

const readPromotionFolder = ({ promotionResultFolder, graphName }, callback) => {
	if (!graphNamePattern.test(graphName || '')) {
		callback(`${moduleName}: '${graphName}' is no name for a graph`);
		return;
	}
	const folderPath = path.join(promotionResultFolder, graphName);
	fs.readFile(path.join(folderPath, checkFileName), 'utf8', (readError, checkText) => {
		if (readError) {
			callback(`${moduleName}: ${graphName} has no promotion result: ${readError.message}`);
			return;
		}
		let promotionCheck;
		try {
			promotionCheck = JSON.parse(checkText);
		} catch (parseError) {
			callback(`${moduleName}: ${path.join(folderPath, checkFileName)} is not JSON: ${parseError.message}`);
			return;
		}
		const faultList = findFaults({ promotionCheck, folderPath });
		if (faultList.length) {
			callback(`${moduleName}: ${folderPath}: ${faultList.join('; ')}`);
			return;
		}
		callback('', { promotionCheck, folderPath });
	});
};

module.exports = { readPromotionFolder, verdictFileName, statementFileName };
