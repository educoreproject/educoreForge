'use strict';

const listNameList = ['referenceList', 'enumList', 'branchList', 'inlineClassList', 'faultList'];

// What the parts of a shape say, as one: their carried properties together, and each kind of list end to end.
const joinFindings = (findingsList) => ({
	carriedProperties: Object.assign({}, ...findingsList.map((findings) => findings.carriedProperties)),
	...Object.fromEntries(
		listNameList.map((listName) => [listName, findingsList.flatMap((findings) => findings[listName] || [])])
	),
});

module.exports = joinFindings;
