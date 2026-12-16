'use strict';

// A path of element names as a reader would say it: 'LEAInfo/BirthDate' gives 'LEA Info / Birth Date'.

const readableName = (name) =>
	name
		.replaceAll('_', ' ')
		// the last capital of a run begins a word: 'LEAInfo'. Not where the run is a plural: 'OtherLEAs'.
		.replace(/([A-Z])(?=[A-Z][a-z])(?![A-Z]s(?:[A-Z]|$))/g, '$1 ')
		.replace(/([a-z0-9])(?=[A-Z])/g, '$1 ');

const readablePath = ({ nameList }) => nameList.map(readableName).join(' / ');

module.exports = { readablePath };
