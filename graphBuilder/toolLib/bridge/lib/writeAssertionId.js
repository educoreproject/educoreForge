'use strict';

// The public address of one link: which node, which relation, which other node, and the decision that
// says so. Two programs that make the same link give it the same address.

const { sha256 } = require('./compactText');
const {
	assertionAddressStart,
	nodeAddressStart,
	predicateWithoutPrefixStart,
	addressStartByPrefix,
} = require('./addressPrefixes.json');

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

// Gives { error, predicateAddress }.
const writePredicateAddress = ({ predicate }) => {
	const colonPosition = predicate.indexOf(':');
	if (colonPosition === -1) {
		return { error: '', predicateAddress: `${predicateWithoutPrefixStart}${predicate}` };
	}
	const prefix = predicate.slice(0, colonPosition);
	const addressStart = addressStartByPrefix[prefix];
	return addressStart
		? { error: '', predicateAddress: `${addressStart}${predicate.slice(colonPosition + 1)}` }
		: { error: `the relation ${predicate} has the unknown prefix ${prefix}` };
};

const writeAssertionId = ({ decisionBlockHash, fromNode, predicateAddress, toNode }) => {
	const addressList = [writeNodeAddress(fromNode), predicateAddress, writeNodeAddress(toNode)];
	return `${assertionAddressStart}${decisionBlockHash}/${sha256(addressList.join('\n'))}`;
};

module.exports = { writeAssertionId, writePredicateAddress };
