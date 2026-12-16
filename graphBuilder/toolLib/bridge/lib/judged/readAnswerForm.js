'use strict';

// The answer form that a wording names. It says what an answer must hold.

const fs = require('fs');
const path = require('path');

const answerFormFolder = path.join(__dirname, '..', '..', '..', '..', 'questionLib', 'answerForms');

const readAnswerForm = ({ answerFormName }, callback) => {
	const answerFormPath = path.join(answerFormFolder, `${answerFormName}.json`);
	if (!fs.existsSync(answerFormPath)) {
		callback(`the wording names the answer form ${answerFormName}, and there is no ${answerFormPath}`);
		return;
	}
	callback('', { answerForm: require(answerFormPath) });
};

module.exports = { readAnswerForm };
