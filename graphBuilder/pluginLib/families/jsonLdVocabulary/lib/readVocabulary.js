'use strict';

const { makeTermOrigin } = require('./termOrigin');
const { findReferenceFaults } = require('./findReferenceFaults');
const { languageTag, termKindList, nameStatementNameList, valueKindByStatementName } = require('./vocabularyRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownFaultCount = 10;
const termIdPattern = /^[A-Za-z][A-Za-z0-9_-]*:\S+$/;
const entryTypeList = termKindList.map(({ entryType }) => entryType);

const isRightByValueKind = {
	text: (found) => typeof found === 'string',
	languageMap: (found) =>
		Boolean(found) && typeof found[languageTag] === 'string' && Object.keys(found).length === 1,
	referenceList: (found) => Array.isArray(found) && found.every((termId) => typeof termId === 'string'),
};

// --------------------------------------------------
// WHAT THE FAMILY HAS NO RULE FOR

const findStatementFaults = (entry) =>
	Object.keys(entry).flatMap((statementName) => {
		const valueKind = valueKindByStatementName[statementName];
		if (!valueKind) {
			return [`${entry['@id']}: the statement ${statementName} has no rule`];
		}
		return isRightByValueKind[valueKind](entry[statementName])
			? []
			: [`${entry['@id']}: ${statementName} isn't a ${valueKind}${valueKind === 'languageMap' ? ` with ${languageTag} alone` : ''}`];
	});

const findEntryFaults = ({ entry, isNative, place }) => {
	if (!entry || typeof entry !== 'object') {
		return [`entry ${place} of @graph is ${JSON.stringify(entry)}`];
	}
	const termId = entry['@id'];
	if (typeof termId !== 'string' || !termIdPattern.test(termId)) {
		return [`an entry's @id is ${JSON.stringify(termId)}`];
	}
	if (!entryTypeList.includes(entry['@type'])) {
		return [`${termId}: the type ${JSON.stringify(entry['@type'])} has no rule`];
	}
	if (!isNative(termId)) {
		return [];
	}
	const hasName = nameStatementNameList.some((statementName) => entry[statementName] !== undefined);
	return [...(hasName ? [] : [`${termId}: it has no name`]), ...findStatementFaults(entry)];
};

// --------------------------------------------------
// READ

// Gives the vocabulary's own entries, and the foreign ones: terms of others that the file describes again.
const moduleFunction =
	({ moduleName } = {}) =>
	({ readJson, vocabularyProfile }) => {
		const { isNative } = makeTermOrigin(vocabularyProfile);

		return ({ sourcePath }, callback) => {
			readJson({ filePath: sourcePath }, (err, result) => {
				const entryList = !err && result.document && result.document['@graph'];
				if (!Array.isArray(entryList)) {
					callback(`${moduleName}: ${err || `${sourcePath}: it has no @graph list`}`);
					return;
				}
				const entryFaultList = entryList.flatMap((entry, place) => findEntryFaults({ entry, isNative, place }));
				const nativeEntryList = entryFaultList.length > 0 ? [] : entryList.filter((entry) => isNative(entry['@id']));
				const faultList = [...entryFaultList, ...findReferenceFaults({ nativeEntryList })];
				if (faultList.length > 0) {
					callback(`${moduleName}: ${faultList.length} faults in the source:\n${faultList.slice(0, shownFaultCount).join('\n')}`);
					return;
				}
				callback('', { nativeEntryList, foreignEntryList: entryList.filter((entry) => !isNative(entry['@id'])) });
			});
		};
	};

module.exports = moduleFunction({ moduleName });
