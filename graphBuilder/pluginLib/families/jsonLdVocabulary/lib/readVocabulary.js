'use strict';

const fs = require('fs');
const { makeTermOrigin } = require('./termOrigin');
const { languageTag, termKindList, nameStatementNameList, valueKindByStatementName } = require('./vocabularyRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownFaultCount = 10;
const termIdPattern = /^[A-Za-z][A-Za-z0-9_-]*:\S+$/;
const entryTypeList = termKindList.map(({ entryType }) => entryType);

const isRightByValueKind = {
	text: (found) => typeof found === 'string',
	languageMap: (found) => Boolean(found) && typeof found[languageTag] === 'string',
	referenceList: (found) => Array.isArray(found) && found.every((termId) => typeof termId === 'string'),
};

const parseText = (sourceText) => {
	try {
		return { err: '', document: JSON.parse(sourceText) };
	} catch (parseError) {
		return { err: parseError.message };
	}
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
			: [`${entry['@id']}: ${statementName} isn't a ${valueKind}${valueKind === 'languageMap' ? ` with ${languageTag}` : ''}`];
	});

const findEntryFaults = ({ entry, isNative }) => {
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
	({ vocabularyProfile }) => {
		const { isNative } = makeTermOrigin(vocabularyProfile);

		return ({ sourcePath }, callback) => {
			fs.readFile(sourcePath, 'utf8', (readError, sourceText) => {
				const { err, document } = readError ? { err: readError.message } : parseText(sourceText);
				if (err || !Array.isArray(document['@graph'])) {
					callback(`${moduleName}: ${sourcePath}: ${err || 'it has no @graph list'}`);
					return;
				}
				const entryList = document['@graph'];
				const faultList = entryList.flatMap((entry) => findEntryFaults({ entry, isNative }));
				if (faultList.length > 0) {
					callback(`${moduleName}: ${faultList.length} faults in the source:\n${faultList.slice(0, shownFaultCount).join('\n')}`);
					return;
				}
				callback('', {
					nativeEntryList: entryList.filter((entry) => isNative(entry['@id'])),
					foreignEntryList: entryList.filter((entry) => !isNative(entry['@id'])),
				});
			});
		};
	};

module.exports = moduleFunction({ moduleName });
