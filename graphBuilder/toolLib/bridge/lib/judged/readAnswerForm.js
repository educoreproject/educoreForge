'use strict';

// The answer form that a wording names. It says what an answer must hold. Like the wordings, the
// forms are in questionLib, the program's own or an extra plugin folder's.

const fs = require('fs');
const path = require('path');

const { tryToRun } = require('../../../../frameworkLib/pluginCaller/lib/callMethod');

const programFolder = path.join(__dirname, '..', '..', '..', '..');

const readAnswerForm = ({ answerFormName, extraPluginFolderList }, callback) => {
	const placeList = [programFolder, ...extraPluginFolderList].map((pluginFolder) =>
		path.join(pluginFolder, 'questionLib', 'answerForms', `${answerFormName}.json`),
	);
	const foundList = placeList.filter((answerFormPath) => fs.existsSync(answerFormPath));
	if (foundList.length === 0) {
		callback(`the wording names the answer form ${answerFormName}, and there is no ${placeList.join(' or ')}`);
		return;
	}
	if (foundList.length > 1) {
		callback(`two answer forms are called ${answerFormName}: ${foundList.join(' and ')}`);
		return;
	}
	const { thrownText, result: answerForm } = tryToRun(() => require(foundList[0]));
	callback(thrownText && `the answer form ${foundList[0]}: it ${thrownText}`, { answerForm });
};

module.exports = { readAnswerForm };
