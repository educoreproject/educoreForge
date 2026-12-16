'use strict';

const makeMergeRows = require('../mergeRows');
const { checkEqual, finish } = require('../../../../test/testKit');

const sourceProfile = {
	listConstraintType: 'picklist',
	profileColumnList: [
		{ columnName: 'shapeID', carriage: 'ownerIdentity' },
		{ columnName: 'propertyID', carriage: 'identityAndTermCurie' },
		{ columnName: 'mandatory', carriage: 'boolean' },
		{ columnName: 'severity', carriage: 'text' },
		{ columnName: 'valueConstraint', carriage: 'byConstraintType' },
		{ columnName: 'valueClass', carriage: 'crossRefLines' },
	],
	knownConflictList: [
		{ shapeID: 'Person', propertyID: 'x:name', columnName: 'mandatory', cellTextList: ['FALSE', 'TRUE'], resolvedCellText: 'TRUE' },
	],
};
const makeRow = (sourceFileName, changed) => ({
	sourceFileName,
	lineNumber: 2,
	cellByHeader: { shapeID: 'Person', propertyID: 'x:name', mandatory: 'TRUE', valueConstraint: '', valueClass: '', ...changed },
});
const merge = (...profileRowList) => {
	const faultList = [];
	const { mergeRows } = makeMergeRows({ sourceProfile, noteFault: (fault) => faultList.push(fault) });
	return { rowList: mergeRows({ profileRowList }), faultList };
};

checkEqual(
	'two files, one property: only one has the column severity, and they differ in mandatory',
	merge(makeRow('a.csv', { mandatory: 'FALSE', valueClass: 'A \nB' }), makeRow('b.csv', { propertyID: ' x:name', severity: 'low', valueClass: 'A\nB' })),
	{
		rowList: [
			{
				shapeID: 'Person',
				propertyID: 'x:name',
				cellTextByColumnName: { mandatory: 'TRUE', severity: 'low', valueConstraint: '', valueClass: 'A\nB' },
				sourceFileNameList: ['a.csv', 'b.csv'],
				conflictList: [{ columnName: 'mandatory', cellTextBySourceFileName: { 'a.csv': 'FALSE', 'b.csv': 'TRUE' }, resolvedCellText: 'TRUE' }],
				origin: 'a.csv line 2, b.csv line 2',
			},
		],
		faultList: [],
	},
);
checkEqual(
	'other properties and shapes stay apart',
	merge(makeRow('a.csv'), makeRow('a.csv', { propertyID: 'x:age' }), makeRow('a.csv', { shapeID: 'School' })).rowList.map(
		({ shapeID, propertyID }) => `${shapeID} ${propertyID}`,
	),
	['Person x:name', 'Person x:age', 'School x:name'],
);

const constraintOf = (valueConstraintType) =>
	merge(makeRow('a.csv', { valueConstraintType, valueConstraint: 'a \nb' })).rowList[0].cellTextByColumnName.valueConstraint;
checkEqual('a constraint is a list or one text', [constraintOf('picklist'), constraintOf('pattern')], ['a\nb', 'a \nb']);

checkEqual('a conflict nobody knows', merge(makeRow('a.csv', { severity: 'low' }), makeRow('b.csv', { severity: 'high' })).faultList, [
	'a.csv line 2, b.csv line 2: Person x:name has different texts in severity: low | high',
]);
checkEqual('a known conflict, with other texts', merge(makeRow('a.csv', { mandatory: 'FALSE' }), makeRow('b.csv', { mandatory: '' })).faultList, [
	'a.csv line 2, b.csv line 2: Person x:name has different texts in mandatory: FALSE | ',
]);
checkEqual('an empty line', merge(makeRow('a.csv', { valueClass: 'A\n\nB' })).faultList, ['a.csv line 2: an empty line in the list valueClass']);

finish();
