'use strict';

// derivedDeclaredCorrespondences: one row for each stated correspondence of a relationship block
// whose other end is a forged node of the other standard (one whose other end is a meaning is an
// answer edge instead). Each end is matched to a pair member by its standard's NAME, never by the
// prefix of its stable ID: CTDL's stable IDs have prefixes such as ceterms: and ceasn: that name no
// standard.

const { readMeaningAddress } = require('../../../../frameworkLib/addresses/readMeaningAddress');
const { firstValueOf, filledTextOrNull, isFilledText } = require('./rowValues');
const { declaredCorrespondenceEdgeType } = require('./derivedRowRules.json');

const pairMemberListOf = ({ header }) => [
	{ standardKey: header.pairA, standardVersion: String(header.pairAVersion) },
	{ standardKey: header.pairB, standardVersion: String(header.pairBVersion) },
];

// Gives { error, declaredCorrespondenceRow }; the row is undefined for an edge that is not one.
const declaredCorrespondenceRow = ({ schemaBlockRefId, pairMemberList, standardNameByStandardKey, record, lineNumber }) => {
	if (record.type !== declaredCorrespondenceEdgeType || !readMeaningAddress({ address: record.toRef.id }).error) {
		return { error: '' };
	}
	const where = `block ${schemaBlockRefId} line ${lineNumber}`;
	const unnamedMember = pairMemberList.find(({ standardKey }) => !isFilledText(standardNameByStandardKey[standardKey]));
	if (unnamedMember) {
		return { error: `${where}: no standard name is known for the pair member ${unnamedMember.standardKey} ${unnamedMember.standardVersion}` };
	}
	const nameOf = ({ standardKey }) => standardNameByStandardKey[standardKey];
	const subjectMember = pairMemberList.find((member) => nameOf(member) === record.fromRef.source);
	if (subjectMember === undefined) {
		return { error: `${where}: the subject's standard ${record.fromRef.source} is neither pair member (${pairMemberList.map(nameOf).join(', ')})` };
	}
	const targetMember = pairMemberList.find((member) => member !== subjectMember);
	if (nameOf(targetMember) !== record.toRef.source) {
		return { error: `${where}: the other end's standard ${record.toRef.source} is not the other pair member (${nameOf(targetMember)})` };
	}
	const properties = record.properties || {};
	const textOf = (propertyName) => filledTextOrNull(firstValueOf(properties[propertyName]));
	return {
		error: '',
		declaredCorrespondenceRow: {
			schemaBlockRefId,
			subjectStableId: record.fromRef.id,
			subjectStandardName: record.fromRef.source,
			subjectStandardVersion: subjectMember.standardVersion,
			targetStableId: record.toRef.id,
			targetStandardName: record.toRef.source,
			targetStandardVersion: targetMember.standardVersion,
			sourcePredicate: textOf('sourcePredicate'),
			matchBasis: textOf('matchBasis'),
			decisionBlockHash: textOf('decisionBlockHash'),
		},
	};
};

// One row for each subject, other end, stated predicate and decision block.
const declaredCorrespondenceIdentityOf = ({ row }) =>
	[row.subjectStableId, row.targetStableId, row.sourcePredicate, row.decisionBlockHash].join('\u0000');

module.exports = { declaredCorrespondenceRow, declaredCorrespondenceIdentityOf, pairMemberListOf };
