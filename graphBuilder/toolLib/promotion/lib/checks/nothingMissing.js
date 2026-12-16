'use strict';

const fs = require('fs');
const path = require('path');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const noOldGold = 'none';

// --------------------------------------------------
// THE THREE PARTS

const findMissingNames = ({ graphFacts, oldGold, leftOutList }) => {
	const hereList = [...graphFacts.standardRootList.map(({ sourceName }) => sourceName), ...graphFacts.hubNameList];
	const oldNameList = [
		...oldGold.standardNameList.map((name) => ({ name, what: 'standard' })),
		...oldGold.hubNameList.map((name) => ({ name, what: 'hub' })),
	];
	return [
		...oldNameList
			.filter(({ name }) => !hereList.includes(name) && !leftOutList.includes(name))
			.map(({ name, what }) => `the ${what} ${name} is in ${oldGold.graphName} and not here`),
		...leftOutList.filter((name) => hereList.includes(name)).map((name) => `${name} is in leftOutList, and it is here`),
	];
};

const findMissingBlocks = ({ memberList }) => {
	const hereList = memberList.map(({ schemaBlockRefId }) => schemaBlockRefId);
	return memberList.flatMap(({ subject, requiredSchemaBlockRefIdList }) =>
		[]
			.concat(requiredSchemaBlockRefIdList || [])
			.filter((schemaBlockRefId) => !hereList.includes(schemaBlockRefId))
			.map((schemaBlockRefId) => `${subject} needs the block ${schemaBlockRefId}, which isn't here`)
	);
};

const findLeftOutLinks = ({ forgeCensus: { verdict, detail } }) =>
	verdict === 'pass' ? [] : [`replay's count didn't pass: ${detail}`];

// --------------------------------------------------
// WHICH BLOCKS ARE OTHERS THAN THE OLD GOLD'S. This refuses nothing

const listChangedMembers = ({ memberList, oldGold }) => {
	const idBySubject = (list) => new Map(list.map(({ subject, schemaBlockRefId }) => [subject, schemaBlockRefId]));
	const nowBySubject = idBySubject(memberList);
	const oldBySubject = idBySubject(oldGold.memberList);
	return [...new Set([...nowBySubject.keys(), ...oldBySubject.keys()])]
		.filter((subject) => nowBySubject.get(subject) !== oldBySubject.get(subject))
		.map((subject) => ({
			subject,
			schemaBlockRefId: nowBySubject.get(subject) || null,
			oldSchemaBlockRefId: oldBySubject.get(subject) || null,
		}));
};

// --------------------------------------------------
// THE CHECK

// The old gold needn't be running: its result folder says what it held.
const readOldGold = ({ settings, replacesGraphName }, callback) => {
	if (replacesGraphName === noOldGold) {
		callback('', { graphName: noOldGold, standardNameList: [], hubNameList: [], memberList: [] });
		return;
	}
	const filePath = path.join(settings.promotion.promotionResultFolder, replacesGraphName, 'promotionCheck.json');
	fs.readFile(filePath, 'utf8', (readError, text) => {
		if (readError) {
			callback(`${moduleName}: what ${replacesGraphName} held isn't known: ${readError.message}`);
			return;
		}
		callback('', JSON.parse(text));
	});
};

const nothingMissing = ({ graphFacts, settings, replacesGraphName, leftOutList }, callback) => {
	readOldGold({ settings, replacesGraphName }, (err, oldGold) => {
		if (err) {
			callback(err);
			return;
		}
		const hasOldGold = replacesGraphName !== noOldGold;
		callback('', {
			reasonList: [
				...findMissingNames({ graphFacts, oldGold, leftOutList }),
				...findMissingBlocks(graphFacts),
				...findLeftOutLinks(graphFacts),
			],
			noteList: hasOldGold ? [] : ['there was no old gold to compare with'],
			changedMemberList: hasOldGold ? listChangedMembers({ memberList: graphFacts.memberList, oldGold }) : [],
		});
	});
};

module.exports = nothingMissing;
