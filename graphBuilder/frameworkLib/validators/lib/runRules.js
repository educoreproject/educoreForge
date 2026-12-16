'use strict';

// Finds and runs the rules that a specification names.

const fs = require('fs');
const path = require('path');
const { makeProblemCollector } = require('./problemList');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// Rules without a module. checkFields settles the first two wherever there is a field list. The others
// are settled while a block's lines or a record's parts are being read, before any rule can run.
const rulesSettledElsewhere = [
	'noUnknownField',
	'fieldGroupsAreWhole',
	'textIsWellFormed',
	'linesAreInOrder',
	'threePartsInOrder',
];

// A rule without a module is a fault in the program, so it stops the program as it starts.
const findRules = ({ ruleList, structureFolder }) =>
	ruleList
		.filter(({ ruleName }) => !rulesSettledElsewhere.includes(ruleName))
		.map((ruleEntry) => {
			const { ruleName } = ruleEntry;
			const filePath = [path.join(structureFolder, 'lib', 'rules'), path.join(__dirname, 'rules')]
				.map((folder) => path.join(folder, `${ruleName}.js`))
				.find((candidatePath) => fs.existsSync(candidatePath));
			if (!filePath) {
				throw new Error(`${moduleName}: the rule ${ruleName} of ${structureFolder} has no module`);
			}
			return { ...ruleEntry, rule: require(filePath) };
		});

const messageOf = ({ failureMessage, detail }) => (detail ? `${failureMessage} ${detail}` : failureMessage);

// For a structure that is held whole. The fields come first: a rule may rely on them.
const checkStructure = ({ fieldProblemList, foundRuleList, structure, specification }) => {
	const { addProblem, getProblemList } = makeProblemCollector();
	fieldProblemList.forEach(addProblem);
	if (fieldProblemList.length > 0) {
		return getProblemList();
	}
	foundRuleList.forEach(({ ruleName, settings, failureMessage, rule }) => {
		rule({ structure, settings, specification }).forEach(({ detail, where = '', count }) =>
			addProblem({ ruleName, message: messageOf({ failureMessage, detail }), where, count }),
		);
	});
	return getProblemList();
};

module.exports = { rulesSettledElsewhere, findRules, checkStructure, messageOf };
