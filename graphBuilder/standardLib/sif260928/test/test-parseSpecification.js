'use strict';

const { parseSpecification } = require('../lib/parseSpecification');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const columnLine = 'Name\tMandatory\tCharacteristics\tType\tDescription\tXPath\tCEDS ID\tFormat';
const parse = (lineList) => parseSpecification({ text: lineList.join('\r\n'), sourceFileName: 'typed.tsv' });

checkEqual(
	'two tables',
	parse([
		'Parcels: Table 1',
		columnLine,
		'@RefId\t*\tM\tRefIdType\tIts ID.\t/Parcels/Parcel/@RefId\t000827\t',
		'Colour\t\tOR\ttoken\t" Its ""real"" colour. "\t/Parcels/Parcel/Colour\t\t"Red, Light blue"',
		'',
		'',
		'Stamps: Table 1',
		columnLine,
		'Price\t\t\t\t  \t/Stamps/Stamp/Price\t\tNN.NN',
	]),
	{
		fault: '',
		fieldList: [
			{
				sourceLineNumber: 3,
				tableTitle: 'Parcels',
				name: '@RefId',
				mandatoryCellText: '*',
				characteristics: 'M',
				obligation: 'mandatory',
				repeatable: false,
				type: 'RefIdType',
				descriptionCellText: 'Its ID.',
				descriptionQuoted: false,
				description: 'Its ID.',
				xpath: '/Parcels/Parcel/@RefId',
				cedsIdCellText: '000827',
				cedsElementId: 'P000827',
			},
			{
				sourceLineNumber: 4,
				tableTitle: 'Parcels',
				name: 'Colour',
				characteristics: 'OR',
				obligation: 'optional',
				repeatable: true,
				type: 'token',
				descriptionCellText: '" Its ""real"" colour. "',
				descriptionQuoted: true,
				description: 'Its ""real"" colour.',
				xpath: '/Parcels/Parcel/Colour',
				format: '"Red, Light blue"',
				codeValueList: ['Red', 'Light blue'],
			},
			{
				sourceLineNumber: 9,
				tableTitle: 'Stamps',
				name: 'Price',
				descriptionCellText: '  ',
				descriptionQuoted: false,
				xpath: '/Stamps/Stamp/Price',
				format: 'NN.NN',
			},
		],
	},
);

checkIncludes(
	'a line of another shape',
	parse(['Parcels: Table 1', columnLine, 'Colour\ttoken']).fault,
	'typed.tsv, line 3: expected 8 cells, but found 2',
);

const goodLine = 'Colour\t\tM\ttoken\t\t/Parcels/Parcel/Colour\t000827\t';
checkEqual('a good line', parse(['Parcels: Table 1', columnLine, goodLine]).fault, '');
[
	['Colour\t\tM', 'Colour\t\tX', 'unknown Characteristics X'],
	['Colour\t\tM', '\t\tM', 'a field without a name'],
	['/Parcels/Parcel/Colour', '', 'the XPath "" doesn\'t have'],
	['/Parcels/Parcel/Colour', '/Parcels', 'the XPath "/Parcels" doesn\'t have'],
	['000827', 'Student', "the CEDS ID Student isn't six digits"],
].forEach(([goodText, wrongText, fault]) =>
	checkIncludes(fault, parse(['Parcels: Table 1', columnLine, goodLine.replace(goodText, wrongText)]).fault, `typed.tsv, line 3: ${fault}`),
);
checkIncludes('no title', parse([columnLine, goodLine]).fault, 'typed.tsv, line 2: a field before the first title');

finish();
