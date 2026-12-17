'use strict';

// SIBLING CODE, ON PURPOSE. The educore website reads these addresses from the published address file and
// answers them (educore/system/code/server/lib/edc-resolver/). The two projects never load each other's code.
// A spelling written here is for ever: change nothing that has been published, and tell the website first.

// The public address of one link: which node, which relation, which other node, and the decision that
// says so. Two programs that make the same link give it the same address. A decision that found no
// match has an address too: its relation is noMatchPredicate and its other node noMatchObject.

const crypto = require('crypto');
const {
	assertionAddressStart,
	nodeAddressStart,
	predicateWithoutPrefixName,
	addressStartByPrefix,
	noMatchPredicate,
	noMatchObject,
} = require('./addressPrefixes.json');

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

const plainCharacterPattern = /[A-Za-z0-9\-._~:]/;

const encodePart = (part) =>
	[...Buffer.from(part.normalize('NFC'), 'utf8')]
		.map((byte) => {
			const character = String.fromCharCode(byte);
			return plainCharacterPattern.test(character)
				? character
				: `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
		})
		.join('');

const encodePath = (pathText) => pathText.split('/').map(encodePart).join('/');

const writeNodeAddress = ({ sourceName, version, stableId }) =>
	/^https?:\/\//.test(stableId)
		? stableId
		: `${nodeAddressStart}${encodePath(`${sourceName}/${version}/${stableId}`)}`;

// A name with a prefix, as owl:sameAs, written out in full. Gives { error, address }.
const writePrefixedAddress = ({ prefixedName }) => {
	const colonPosition = prefixedName.indexOf(':');
	const prefix = prefixedName.slice(0, colonPosition);
	const addressStart = addressStartByPrefix[prefix];
	return addressStart
		? { error: '', address: `${addressStart}${prefixedName.slice(colonPosition + 1)}` }
		: { error: `${prefixedName} has the unknown prefix ${prefix}` };
};

// A relation without a prefix is one of SKOS's: a judge says closeMatch, a publisher's own table
// says skos:closeMatch or owl:sameAs. The bridge and publishing both write relations by this rule.
const writePredicateCurie = ({ predicate }) =>
	predicate.indexOf(':') === -1 ? `${predicateWithoutPrefixName}:${predicate}` : predicate;

// Gives { error, predicateAddress }.
const writePredicateAddress = ({ predicate }) => {
	const { error, address } = writePrefixedAddress({ prefixedName: writePredicateCurie({ predicate }) });
	return error ? { error: `the relation ${error}` } : { error: '', predicateAddress: address };
};

const writeAssertionId = ({ decisionBlockHash, fromNode, predicateAddress, toNode }) => {
	const addressList = [writeNodeAddress(fromNode), predicateAddress, writeNodeAddress(toNode)];
	return `${assertionAddressStart}${decisionBlockHash}/${sha256(addressList.join('\n'))}`;
};

// A row of a person's set: the same, with its one author's address as a fourth line, so two people
// asserting one link are two records (ML3 ruling R-c', 2026-10-25).
const assertionIdWithAuthor = ({ decisionBlockHash, fromNode, predicateAddress, toNode, authorAddress }) => {
	const addressList = [writeNodeAddress(fromNode), predicateAddress, writeNodeAddress(toNode), authorAddress];
	return `${assertionAddressStart}${decisionBlockHash}/${sha256(addressList.join('\n'))}`;
};

// The other node of a decision that found no match, written out in full.
const noMatchObjectAddress = writePrefixedAddress({ prefixedName: noMatchObject }).address;

module.exports = {
	writeAssertionId,
	assertionIdWithAuthor,
	writePredicateAddress,
	writePredicateCurie,
	writePrefixedAddress,
	writeNodeAddress,
	noMatchPredicate,
	noMatchObject,
	noMatchObjectAddress,
};
