'use strict';

// Makes the validator of a structure that is one object: its fields first, then its rules.

const { checkFields } = require('./checkFields');
const { findRules, checkStructure } = require('./runRules');

const makeStructureValidator = ({ specification, fieldList, structureFolder }) => {
	const foundRuleList = findRules({ ruleList: specification.ruleList, structureFolder });

	const findProblems = (structure) =>
		checkStructure({
			fieldProblemList: checkFields({ fieldList, value: structure }),
			foundRuleList,
			structure,
			specification,
		});

	return { findProblems };
};

module.exports = { makeStructureValidator };
