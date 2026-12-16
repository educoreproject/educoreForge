'use strict';

const uniqueList = (list) => [...new Set(list)];

// Which classes a property is in, as their IDs.
const domainRuleByName = {
	domainFields:
		({ readList }) =>
		(property) => {
			const everyClassId = readList(property, 'allDomainIds');
			return uniqueList(everyClassId.length > 0 ? everyClassId : readList(property, 'domainId'));
		},

	hasPropertyEdges:
		({ classesOfProperty, readFact }) =>
		(property) =>
			uniqueList(classesOfProperty(property).map((classNode) => readFact(classNode, 'domainId'))).sort(),
};

module.exports = { domainRuleByName };
