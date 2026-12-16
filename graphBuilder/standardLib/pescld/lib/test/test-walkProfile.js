'use strict';

const makeWalk = require('../walkProfile');
const vocabulary = require('../../../../pluginLib/vocabulary/vocabulary');
const sourceProfile = require('../../sourceProfile.json');
const { checkEqual, finish } = require('../../../../test/testKit');

const makeShape = (shapeID, changed) => ({ sourceFileName: 's.csv', lineNumber: 2, cellByHeader: { shapeID, label: `${shapeID} label`, ...changed } });
const makeProperty = (propertyID, changed) => ({
	sourceFileName: 'p.csv',
	lineNumber: 3,
	cellByHeader: { shapeID: 'Person', propertyID, propertyLabel: `${propertyID} label`, valueConstraintType: '', valueConstraint: '', valueClass: '', ...changed },
});
const walk = ({ shapeRowList, profileRowList }) => {
	const callList = [];
	const graphKit = {
		rootStableId: 'root',
		makeNode: (request) => callList.push(request),
		addEdge: ({ origin, ...request }) => callList.push(request),
		addOptionValue: (request) => callList.push(request),
	};
	const { walkProfile } = makeWalk({ vocabulary, sourceProfile });
	const { faultList } = walkProfile({ parsed: { shapeRowList, profileRowList, namespaceIriByPrefix: { x: 'urn:x#' } }, graphKit });
	return { callList, faultList };
};

const { callList, faultList } = walk({
	shapeRowList: [makeShape('Person', { target: 'x:Person', Closed: 'FALSE' }), makeShape('Address', { label: '' })],
	profileRowList: [
		makeProperty('x:level', { valueConstraintType: 'picklist', valueConstraint: 'x:High\nlow\nlow' }),
		makeProperty('x:home', { valueShape: 'Address', valueClass: 'x:Place', valueConstraintType: 'maxLength' }),
		makeProperty('x:code', { valueConstraint: 'abc', note: 'Often.' }),
	],
});
const stableIdOf = ({ stableId, optionValueStableId }) => stableId || optionValueStableId;
const find = (wantedId) => callList.find((call) => stableIdOf(call) === wantedId);

checkEqual('no faults', faultList, []);
checkEqual(
	'the nodes',
	callList.filter(stableIdOf).map((call) => [stableIdOf(call), call.perStandardLabel, call.name]),
	[
		['pescld:shape/Person', 'PescLdShape', 'Person label'],
		['pescld:shape/Address', 'PescLdShape', undefined],
		['pescld:shape/Person/x:level', 'PescLdProperty', 'x:level label'],
		['pescld:picklist/Person/x:level', 'PescLdPicklist', 'x:level label'],
		['pescld:picklist/Person/x:level/x:High', 'PescLdPicklistValue', 'x:High'],
		['pescld:picklist/Person/x:level/low', 'PescLdPicklistValue', 'low'],
		['pescld:shape/Person/x:home', 'PescLdProperty', 'x:home label'],
		['pescld:shape/Person/x:code', 'PescLdProperty', 'x:code label'],
	],
);
checkEqual(
	'the edges',
	callList.filter(({ edgeType }) => edgeType).map((edge) => [edge.fromStableId, edge.edgeType, edge.toStableId].join(' ')),
	[
		'root HAS_CLASS pescld:shape/Person',
		'root HAS_CLASS pescld:shape/Address',
		'pescld:shape/Person HAS_PROPERTY pescld:shape/Person/x:level',
		'pescld:shape/Person/x:level HAS_OPTION_SET pescld:picklist/Person/x:level',
		'pescld:shape/Person HAS_PROPERTY pescld:shape/Person/x:home',
		'pescld:shape/Person/x:home REFERENCES pescld:shape/Address',
		'pescld:shape/Person HAS_PROPERTY pescld:shape/Person/x:code',
	],
);

checkEqual('a shape', find('pescld:shape/Person').carriedProperties, { termCurie: 'x:Person', termIri: 'urn:x#Person', shapeClosed: false });
checkEqual('where a property stands', find('pescld:shape/Person/x:code').structural, {
	parentId: 'pescld:shape/Person',
	path: 'Person.x:code',
	owningName: 'Person label',
});
checkEqual('one constraint', find('pescld:shape/Person/x:code').carriedProperties, {
	termCurie: 'x:code',
	termIri: 'urn:x#code',
	usageNote: 'Often.',
	description: 'Often.',
	valueConstraint: 'abc',
	sourceTabs: '["p.csv"]',
});
checkEqual('a constraint type without a constraint', find('pescld:shape/Person/x:home').carriedProperties, {
	termCurie: 'x:home',
	termIri: 'urn:x#home',
	valueConstraintType: 'maxLength',
	valueConstraintDeclaredEmpty: true,
	sourceTabs: '["p.csv"]',
	crossRefs: '[{"raw":"x:Place","locator":"valueClass"}]',
});
checkEqual(
	'a value that is a term, and one that is there twice',
	['x:High', 'low'].map((value) => find(`pescld:picklist/Person/x:level/${value}`).carriedProperties),
	[{ termCurie: 'x:High', termIri: 'urn:x#High' }, { listRepeatCount: 2 }],
);

checkEqual(
	'an unknown constraint type',
	walk({ shapeRowList: [], profileRowList: [makeProperty('x:a', { valueConstraintType: 'new' })] }).faultList,
	["p.csv line 3: the constraint type new isn't in the profile"],
);

finish();
