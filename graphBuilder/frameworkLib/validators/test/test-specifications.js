'use strict';

// Every specification: each rule it names has a module, and each type of value is known.

const fs = require('fs');
const path = require('path');
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');
const { fieldTypes } = require('../lib/fieldTypes');
const { findRules, rulesSettledElsewhere } = require('../lib/runRules');
const { validateBlock } = require('../lib/validateBlock');

const validatorsFolder = path.join(__dirname, '..');
const answerFormFolder = path.join(validatorsFolder, '..', '..', 'questionLib', 'answerForms');

const specificationList = [
	...fs
		.readdirSync(validatorsFolder)
		.map((name) => path.join(validatorsFolder, name, `${name}.specification.json`))
		.filter((filePath) => fs.existsSync(filePath))
		.map((filePath) => ({ filePath, structureFolder: path.dirname(filePath) })),
	...fs.readdirSync(answerFormFolder).map((name) => ({
		filePath: path.join(answerFormFolder, name),
		structureFolder: path.join(validatorsFolder, 'judgeAnswer'),
	})),
];
checkTrue('there are nine or more', specificationList.length >= 9);

const listValueTypes = (value) => {
	if (value === null || typeof value !== 'object') {
		return [];
	}
	const ownList = typeof value.fieldName === 'string' && value.valueType !== undefined ? [value.valueType] : [];
	return [...ownList, ...Object.values(value).flatMap(listValueTypes)];
};

specificationList.forEach(({ filePath, structureFolder }) => {
	const specification = require(filePath);
	const name = path.basename(filePath);
	const unknownTypeList = listValueTypes(specification).filter((valueType) => !fieldTypes[valueType]);
	checkEqual(`${name}: types`, unknownTypeList, []);

	const ruleList = specification.ruleList || [];
	let faultText = '';
	let foundRuleList = [];
	try {
		foundRuleList = findRules({ ruleList, structureFolder });
	} catch (err) {
		faultText = err.message;
	}
	checkEqual(`${name}: rules`, faultText, '');
	checkTrue(`${name}: each is a function`, foundRuleList.every(({ rule }) => typeof rule === 'function'));
	checkEqual(
		`${name}: each rule runs or is settled elsewhere`,
		foundRuleList.length + ruleList.filter(({ ruleName }) => rulesSettledElsewhere.includes(ruleName)).length,
		ruleList.length,
	);
});

validateBlock({ blockType: 'topology', blockBuffer: Buffer.alloc(0) }, (err) =>
	checkIncludes('a kind that does not exist', err, 'no kind of block named topology'),
);

finish();
