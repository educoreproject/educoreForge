'use strict';

const describeTerm = require('../describeTerm');
const { checkEqual, finish } = require('../../../../../test/testKit');

const definitionTable = { tableNumber: 2, noteTextByNumber: { 1: 'First.', 3: 'Third.' } };
const termTable = { tableNumber: 13 };

const describe = ({ description = 'Text.', termIri = 'urn:x#size', termNamespace = 'x', ...changed } = {}) =>
	describeTerm({
		pair: {
			definitionRow: { lineNumber: 4, cellByColumnName: { clauseRef: '5.1', alias: 'size', description, domain: '' }, mistakeIdList: ['D1'] },
			termRow: {
				lineNumber: 9,
				cellByColumnName: { alias: 'size', termIri, termNamespace, termDescription: 'Other text.' },
				mistakeIdList: ['D1', 'D8'],
			},
			...changed,
		},
		definitionTable,
		termTable: 'termRow' in changed ? undefined : termTable,
		noIriCellText: '—',
	});

checkEqual('both rows', describe({ description: 'See NOTE 3 and NOTE 1.' }), {
	name: 'size',
	description: 'See NOTE 3 and NOTE 1.',
	carriedProperties: {
		clauseRef: '5.1',
		domain: '',
		termIri: 'urn:x#size',
		termNamespace: 'x',
		termDescription: 'Other text.',
		referencedNotes: 'NOTE 3—Third.\nNOTE 1—First.',
		sourceTables: 'Table 2, Table 13',
		sourceErratum: 'D1,D8',
	},
	namespacePrefix: 'x',
	faultList: [],
});

const withoutIri = describe({ termIri: '—', termNamespace: '—' });
checkEqual('a term of no vocabulary', [withoutIri.namespacePrefix, withoutIri.carriedProperties, withoutIri.faultList], [
	undefined,
	{ clauseRef: '5.1', domain: '', termDescription: 'Other text.', sourceTables: 'Table 2, Table 13', sourceErratum: 'D1,D8' },
	[],
]);

const withoutTermRow = describe({ termRow: undefined });
checkEqual('no term table', [withoutTermRow.namespacePrefix, withoutTermRow.carriedProperties, withoutTermRow.faultList], [
	undefined,
	{ clauseRef: '5.1', domain: '', sourceTables: 'Table 2', sourceErratum: 'D1' },
	[],
]);

checkEqual('the mark in one cell only', describe({ termIri: '—' }).faultList, ['line 9: size has an IRI or a namespace, but not both']);
checkEqual('a note that is not there', describe({ description: 'See NOTE 2.' }).faultList, ['line 4: size: Table 2 has no NOTE 2']);

finish();
