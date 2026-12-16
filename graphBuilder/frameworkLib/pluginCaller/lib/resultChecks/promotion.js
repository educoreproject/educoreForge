'use strict';

// What a promotion plugin promises beyond the fields of its results. Above all, the graph's side may
// not excuse itself: only the source may say that a statement is left out on purpose.

const { findRepeated } = require('./lib/findRepeated');

const isObject = (statement) => statement !== null && typeof statement === 'object';

const checkStatements = ({ statementByKey, findFault }) =>
	statementByKey instanceof Map
		? [...statementByKey]
				.map(([statementKey, statement]) => ({
					statementKey,
					fault: isObject(statement) ? findFault(statement) : 'is not an object',
				}))
				.filter(({ fault }) => fault)
				.map(({ statementKey, fault }) => `statement ${statementKey}: ${fault}`)
		: ['statementByKey is not a Map'];

const valueFault = ({ valueText }) =>
	valueText === undefined || typeof valueText === 'string' ? '' : 'valueText is not a text';

// --------------------------------------------------
// THE THREE METHODS

const describeComparison = ({ result: { omittedKindList, omissionText } }) =>
	omittedKindList.length > 0 && omissionText.trim() === ''
		? ['omissionText is blank, and omittedKindList is not empty']
		: [];

const readSourceStatements = ({ result: { statementByKey }, reference: { omittedKindList } }) => [
	...(statementByKey.size === 0 ? ['the source gave no statement'] : []),
	...checkStatements({
		statementByKey,
		findFault: ({ valueText, omittedKind }) =>
			omittedKind === undefined || omittedKindList.includes(omittedKind)
				? valueFault({ valueText })
				: `omittedKind ${omittedKind} is not in omittedKindList`,
	}),
];

const readGraphStatements = ({ result: { statementByKey, rebuiltFileList } }) => [
	...checkStatements({
		statementByKey,
		findFault: ({ valueText, omittedKind }) =>
			omittedKind === undefined ? valueFault({ valueText }) : 'the graph may not leave a statement out',
	}),
	...findRepeated(rebuiltFileList.map(({ fileName }) => fileName)).map((name) => `two rebuilt files are called ${name}`),
];

module.exports = { describeComparison, readSourceStatements, readGraphStatements };
