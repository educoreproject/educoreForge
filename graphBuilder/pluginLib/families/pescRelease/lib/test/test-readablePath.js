'use strict';

const { readablePath } = require('../readablePath');
const { checkEqual, finish } = require('../../../../../test/testKit');

const expectedByName = {
	BirthDate: 'Birth Date',
	LEAInfo: 'LEA Info',
	OtherLEAs: 'Other LEAs',
	LEAsServed: 'LEAs Served',
	LEAsx: 'LE Asx',
	W4Date: 'W4 Date',
	Note_Message: 'Note Message',
	plain: 'plain',
};
Object.keys(expectedByName).forEach((name) => checkEqual(name, readablePath({ nameList: [name] }), expectedByName[name]));
checkEqual('a path', readablePath({ nameList: ['Student', 'BirthDate'] }), 'Student / Birth Date');

finish();
