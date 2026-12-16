'use strict';

const fs = require('fs');
const path = require('path');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// What the gold held that a new one follows, from its result folder; the graph needn't be there any more. Nothing, when it
// follows none.
const readOldGold = ({ settings, replacesGraphName }, callback) => {
	if (replacesGraphName === 'none') {
		callback('', { oldGold: undefined });
		return;
	}
	const filePath = path.join(settings.promotion.promotionResultFolder, replacesGraphName, 'promotionCheck.json');
	fs.readFile(filePath, 'utf8', (readError, text) => {
		if (readError) {
			const isAbsent = readError.code === 'ENOENT';
			const reason = isAbsent ? `there is no file ${filePath}` : readError.message;
			callback(`${moduleName}: what ${replacesGraphName} held isn't known: ${reason}`);
			return;
		}
		callback('', { oldGold: JSON.parse(text) });
	});
};

module.exports = { readOldGold };
