'use strict';

// The addresses a mapping-layer file writes: an element's, a subject's CURIE and its curie_map entry, a layer's, a layer
// version's, an interpretation's, and a row's record_id. Each gives { error } or its result; nothing is repaired.
//
// SIBLING SPELLINGS, ON PURPOSE: the website answers these addresses. They are the old uriScheme.json's, kept byte for byte.
// The record_id of a row goes through frameworkLib/addresses (writeAssertionId, and assertionIdWithAuthor for a curated
// row's one author), so a set, the graph and the address file cannot spell one link two ways.

const crypto = require('crypto');

const { writeAssertionId, assertionIdWithAuthor } = require('../../../../frameworkLib/addresses/writeAssertionId');
const rules = require('./layerSetRules.json');

const literalCharacterSet = new Set(rules.literalCharacterText.split(''));
const hexDigitText = '0123456789ABCDEF';
const spellingByStandardName = Object.fromEntries(rules.elementSpellingList.map((spelling) => [spelling.standardName, spelling]));

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const isAbsoluteAddress = (text) => rules.absoluteAddressStartList.some((start) => text.startsWith(start));
const isText = (text) => typeof text === 'string' && text.length > 0;
const prefixOf = (curieText) => curieText.slice(0, curieText.indexOf(':'));

// One piece: NFC UTF-8, each byte kept if its character is literal, else %XX in uppercase hex.
const encodePiece = (text) => {
	if (typeof text !== 'string') {
		return { error: `the piece ${JSON.stringify(text)} is not text` };
	}
	const normalText = text.normalize('NFC');
	if (rules.forbiddenPieceTextList.includes(normalText)) {
		return { error: `the piece ${JSON.stringify(normalText)} cannot stand in an address` };
	}
	const pieceText = [...Buffer.from(normalText, 'utf8')]
		.map((byte) => {
			const character = byte < 128 ? String.fromCharCode(byte) : '';
			return literalCharacterSet.has(character) ? character : `%${hexDigitText[byte >> 4]}${hexDigitText[byte & 15]}`;
		})
		.join('');
	return { pieceText };
};

// A path keeps its '/': each piece between is encoded.
const encodePath = (text) => {
	const encodedList = text.split('/').map(encodePiece);
	const fault = encodedList.find(({ error }) => error);
	return fault ? { error: `${fault.error} (in ${JSON.stringify(text)})` } : { pathText: encodedList.map(({ pieceText }) => pieceText).join('/') };
};

const encodeAll = (partList) => {
	const encodedList = partList.map(encodePiece);
	const fault = encodedList.find(({ error }) => error);
	return fault ? { error: fault.error } : { pieceList: encodedList.map(({ pieceText }) => pieceText) };
};

// A standard listed in elementSpellingList spells its absolute stableIds by its prefix; any other keeps the stableId.
const elementSpellingOf = ({ standardName, stableId }) => {
	const spelling = spellingByStandardName[standardName];
	if (!spelling) {
		return { elementSpelling: stableId };
	}
	return stableId.startsWith(spelling.stableIdStart)
		? { elementSpelling: `${spelling.curiePrefix}:${stableId.slice(spelling.stableIdStart.length)}` }
		: { error: `the ${standardName} stableId '${stableId}' is outside ${spelling.stableIdStart}, so it has no element address` };
};

// {standardName}/{standardVersion}/{element path}, and {...}@{layerKey}/{versionTag} for an interpretation.
const elementAddressOf = ({ standardName, standardVersion, stableId, layerKey, versionTag }) => {
	const spelled = elementSpellingOf({ standardName, stableId });
	if (spelled.error) {
		return spelled;
	}
	const named = encodeAll([standardName, standardVersion]);
	const elementPath = encodePath(spelled.elementSpelling);
	if (named.error || elementPath.error) {
		return { error: named.error || elementPath.error };
	}
	const elementAddress = `${rules.addressStart}${named.pieceList.join('/')}/${elementPath.pathText}`;
	if (layerKey === undefined) {
		return { elementAddress, elementSpelling: spelled.elementSpelling, elementPathText: elementPath.pathText };
	}
	const layerParts = encodeAll([layerKey, versionTag]);
	return layerParts.error ? layerParts : { elementAddress: `${elementAddress}@${layerParts.pieceList.join('/')}` };
};

// The subject CURIE and the curie_map entry that expands it to the element address by plain concatenation. A prefix
// SSSOM or the set itself reserves (CTDL-ASN's skos:) would rebind that prefix for the whole set, predicates included, so
// it is written qualified by its standard (ctdlasn_skos:); the expansion, and so the element address, is unchanged.
const curiePrefixPattern = /^[A-Za-z_][A-Za-z0-9_]*$/;
const subjectCurieOf = ({ stableId, standardName, standardVersion, standardKey }) => {
	if (!isText(standardKey) || !curiePrefixPattern.test(standardKey)) {
		return { error: `the subject ${JSON.stringify(stableId)} comes with no standardKey a CURIE prefix can carry (${JSON.stringify(standardKey)})` };
	}
	const made = elementAddressOf({ standardName, standardVersion, stableId });
	if (made.error) {
		return made;
	}
	const elementPrefix = prefixOf(made.elementSpelling);
	if (!curiePrefixPattern.test(elementPrefix)) {
		return { error: `the subject ${JSON.stringify(stableId)} has no CURIE prefix a curie_map can hold` };
	}
	const localText = made.elementPathText.slice(elementPrefix.length + 1);
	const expansion = made.elementAddress.slice(0, made.elementAddress.length - localText.length);
	if (!expansion.endsWith(`/${elementPrefix}:`)) {
		return { error: `the element address ${made.elementAddress} does not end in /${elementPrefix}: and the local part` };
	}
	const prefix = rules.reservedCuriePrefixList.includes(elementPrefix) ? `${standardKey}${rules.reservedPrefixQualifierText}${elementPrefix}` : elementPrefix;
	if (rules.reservedCuriePrefixList.includes(prefix)) {
		return { error: `the subject prefix ${prefix} is reserved even when qualified` };
	}
	return { subjectCurie: `${prefix}:${localText}`, prefix, expansion, elementAddress: made.elementAddress };
};

// A node's address in a record_id: an absolute stableId is its own, a vocabulary term its term address, else the element's.
const nodeAddressOf = ({ stableId, standardName, standardVersion }) => {
	if (isAbsoluteAddress(stableId)) {
		return { nodeAddress: stableId };
	}
	if (stableId === rules.noTermFound.objectId) {
		return { nodeAddress: rules.noTermFound.objectIri };
	}
	const made = elementAddressOf({ standardName, standardVersion, stableId });
	return made.error ? made : { nodeAddress: made.elementAddress };
};

const predicateAddressOf = (predicateCurie) => {
	const addressStart = rules.predicateAddressStartByPrefix[prefixOf(predicateCurie)];
	return addressStart === undefined ? { error: `the predicate ${predicateCurie} has no address start` } : { predicateAddress: `${addressStart}${predicateCurie.slice(predicateCurie.indexOf(':') + 1)}` };
};

// The public address of one row. authorAddress is given for a curated row only.
const recordIdOf = ({ decisionBlockHash, subject, predicateCurie, object, authorAddress }) => {
	const subjectMade = nodeAddressOf(subject);
	const objectMade = nodeAddressOf(object);
	const predicateMade = predicateAddressOf(predicateCurie);
	const fault = [subjectMade, objectMade, predicateMade].find(({ error }) => error);
	if (fault) {
		return { error: fault.error };
	}
	if (authorAddress === undefined) {
		return {
			recordId: writeAssertionId({
				decisionBlockHash,
				fromNode: { stableId: subjectMade.nodeAddress },
				predicateAddress: predicateMade.predicateAddress,
				toNode: { stableId: objectMade.nodeAddress },
			}),
		};
	}
	return {
		recordId: assertionIdWithAuthor({
			decisionBlockHash,
			fromNode: { stableId: subjectMade.nodeAddress },
			predicateAddress: predicateMade.predicateAddress,
			toNode: { stableId: objectMade.nodeAddress },
			authorAddress,
		}),
	};
};

const layerAddressOf = ({ layerKey }) => {
	const made = encodeAll([layerKey]);
	return made.error ? made : { layerAddress: `${rules.addressStart}${rules.layerFolderName}/${made.pieceList[0]}` };
};

const layerVersionAddressOf = ({ layerKey, versionTag }) => {
	const made = encodeAll([layerKey, versionTag]);
	return made.error ? made : { layerVersionAddress: `${rules.addressStart}${rules.layerFolderName}/${made.pieceList.join('/')}` };
};

const layerContentAddressOf = ({ layerKey, contentId }) => {
	const made = encodeAll([layerKey, contentId]);
	return made.error ? made : { layerContentAddress: `${rules.addressStart}${rules.layerFolderName}/${made.pieceList[0]}/sha256/${made.pieceList[1]}` };
};

const siteRegistryAddress = `${rules.addressStart}${rules.siteRegistryRelativePath.replace(/\.sssom\.yml$/, '')}`;

const edcCurieOf = (address) => (address.startsWith(rules.addressStart) ? `${rules.edcPrefix}:${address.slice(rules.addressStart.length)}` : address);

module.exports = {
	encodePiece,
	subjectCurieOf,
	elementAddressOf,
	recordIdOf,
	layerAddressOf,
	layerVersionAddressOf,
	layerContentAddressOf,
	siteRegistryAddress,
	edcCurieOf,
	prefixOf,
	sha256,
};
