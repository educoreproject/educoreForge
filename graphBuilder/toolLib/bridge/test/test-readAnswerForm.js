'use strict';

// Where an answer form is looked for: in the program's own questionLib and in the extra folders.

const path = require('path');

const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { readAnswerForm } = require('../lib/judged/readAnswerForm');

const programFolder = path.join(__dirname, '..', '..', '..');
const extraFolder = path.join(programFolder, 'test', 'parts');

const read = (answerFormName, extraPluginFolderList) => {
	let outcome;
	readAnswerForm({ answerFormName, extraPluginFolderList }, (err, result) => {
		outcome = { err, structureName: result?.answerForm?.structureName };
	});
	return outcome;
};

checkEqual("the program's own", read('matching', [extraFolder]), { err: '', structureName: 'answerForm.matching' });
checkEqual("an extra folder's", read('plainMatching', [extraFolder]), {
	err: '',
	structureName: 'answerForm.plainMatching',
});
checkIncludes('not without the folder', read('plainMatching', []).err, 'there is no');
checkIncludes('one that nobody wrote', read('nobodyWroteThis', [extraFolder]).err, 'names the answer form nobodyWroteThis');
checkIncludes('two of one name', read('matching', [programFolder]).err, 'two answer forms are called matching');

finish();
