'use strict';

const { trimCell, splitLines, makeReadCells } = require('../readCells');
const { checkEqual, finish } = require('../../../../test/testKit');

const sourceProfile = { curiePattern: '^([a-z]+):([A-Za-z]+)$', booleanByCellText: { TRUE: true, FALSE: false } };
const faultList = [];
const { isCurie, expandCurie, carryColumns } = makeReadCells({
	sourceProfile,
	namespaceIriByPrefix: { x: 'urn:x#' },
	noteFault: (fault) => faultList.push(fault),
});

checkEqual('a cell', [trimCell(' a b '), trimCell(undefined)], ['a b', '']);
checkEqual('a list', [splitLines('a\n b '), splitLines('')], [['a', 'b'], []]);
checkEqual('is it a prefix and a name?', [isCurie('x:size'), isCurie('size')], [true, false]);
checkEqual('a term', expandCurie({ curieText: 'x:size', origin: 'here' }), { termCurie: 'x:size', termIri: 'urn:x#size' });

const columnList = [
	{ columnName: 'id', carriage: 'identity' },
	{ columnName: 'note', carriage: 'text', propertyName: 'usageNote', dmeTextPropertyName: 'description' },
	{ columnName: 'kind', carriage: 'text', propertyName: 'kind' },
	{ columnName: 'closed', carriage: 'boolean', propertyName: 'isClosed' },
];
const carry = (cellTextByColumnName) => carryColumns({ columnList, cellTextByColumnName, origin: 'here' });
checkEqual('columns', carry({ id: 'a', note: 'Often.', kind: '', closed: 'FALSE' }), {
	usageNote: 'Often.',
	description: 'Often.',
	isClosed: false,
});
checkEqual('no faults so far', faultList, []);

expandCurie({ curieText: 'y:size', origin: 'here' });
expandCurie({ curieText: 'size', origin: 'here' });
carry({ closed: 'maybe' });
checkEqual('faults', faultList, [
	"here: the prefix of y:size isn't declared",
	"here: size isn't a prefix and a name",
	'here: closed is maybe, not one of TRUE, FALSE',
]);

finish();
