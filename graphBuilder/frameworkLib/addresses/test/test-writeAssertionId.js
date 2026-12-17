'use strict';

// The hash was made with shasum from these three lines:
//     https://w3id.org/EDUcore/Toy/Release%201/toy:a%C3%A9/b%23c
//     http://www.w3.org/2004/02/skos/core#closeMatch
//     http://x.org/card

const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { writeAssertionId, writePredicateAddress, noMatchObjectAddress } = require('../writeAssertionId');
const { writeManifestAddress, writeManifestByContentAddress } = require('../writeManifestAddress');

const { predicateAddress } = writePredicateAddress({ predicate: 'closeMatch' });
const decisionBlockHash = 'a'.repeat(64);

// The accent is written as a character of its own here. The address joins it to its letter.
const fromNode = { sourceName: 'Toy', version: 'Release 1', stableId: 'toy:aé/b#c'.replace('ae', 'e').replace('toy:', 'toy:a') };
const toNode = { sourceName: 'Other', version: '1', stableId: 'http://x.org/card' };

checkEqual(
	'the address of a link',
	writeAssertionId({ decisionBlockHash, fromNode, predicateAddress, toNode }),
	`https://w3id.org/EDUcore/assertion/${decisionBlockHash}/74a792aa730a37eb1776d5e17bb635f564cdb7836a61656d7b74e15861e75cf6`,
);
checkEqual('a prefix is written out', writePredicateAddress({ predicate: 'owl:sameAs' }), {
	error: '',
	predicateAddress: 'http://www.w3.org/2002/07/owl#sameAs',
});
checkIncludes('an unknown prefix', writePredicateAddress({ predicate: 'odd:like' }).error, 'unknown prefix odd');

checkEqual('the other node of no match', noMatchObjectAddress, 'https://w3id.org/sssom/NoTermFound');
checkEqual('a relation of no match', writePredicateAddress({ predicate: 'skos:mappingRelation' }).predicateAddress, 'http://www.w3.org/2004/02/skos/core#mappingRelation');
checkEqual('a manifest by its label', writeManifestAddress({ publicLabel: 'educore-2026-12-13' }), 'https://w3id.org/EDUcore/manifest/educore-2026-12-13');
checkEqual(
	'a manifest by its content',
	writeManifestByContentAddress({ manifestId: 'f'.repeat(64) }),
	`https://w3id.org/EDUcore/manifest/sha256/${'f'.repeat(64)}`,
);

finish();
