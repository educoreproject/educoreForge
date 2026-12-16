'use strict';

// Are a search's settings exactly the ones it knows, each with a value it can use? Gives the first
// fault as text, or ''.

const isCount = (setting) => Number.isInteger(setting) && setting > 0;
const isCosine = (setting) => typeof setting === 'number' && setting >= -1 && setting <= 1;

const checkSettings = ({ searchName, searchSettings, isRightByName }) => {
	const knownNameList = Object.keys(isRightByName);
	const unknownName = Object.keys(searchSettings).find((name) => !knownNameList.includes(name));
	if (unknownName) {
		return `${searchName} doesn't know the setting '${unknownName}'. It has ${knownNameList.join(', ')}`;
	}
	const missingName = knownNameList.find((name) => searchSettings[name] === undefined);
	if (missingName) {
		return `${searchName} needs the setting '${missingName}'`;
	}
	const wrongName = knownNameList.find((name) => !isRightByName[name](searchSettings[name]));
	if (wrongName) {
		return `${searchName} can't use ${JSON.stringify(searchSettings[wrongName])} as '${wrongName}'`;
	}
	return '';
};

module.exports = { checkSettings, isCount, isCosine };
