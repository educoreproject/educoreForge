'use strict';

// Where an element stands in the document, told from its occurrences. A section is the first two
// names below the root element.

const readablePath = require('../../../../names/readablePath');

const sectionDepth = 2;
const sampleCountBySection = 2;
const wayList = ['content', 'base', 'xsiType'];

const sectionPathFor = ({ nameList }) => nameList.slice(0, 1 + sectionDepth).join('/');

const describePaths = ({ occurrenceList }) => {
	const occurrenceListBySection = Map.groupBy(occurrenceList, sectionPathFor);
	return {
		contextText: readablePath(occurrenceList[0]),
		contextPathSampleList: [...occurrenceListBySection.values()].flatMap((sectionOccurrenceList) =>
			sectionOccurrenceList.slice(0, sampleCountBySection).map(readablePath),
		),
		contextPathCount: occurrenceList.length,
		occurrenceSectionList: [...occurrenceListBySection.keys()].sort(),
		reachableVia: wayList.filter((way) => occurrenceList.some(({ reachableVia }) => reachableVia === way)),
	};
};

module.exports = { describePaths, sectionPathFor };
