'use strict';

// Every record has the fields the contract gives it, and no others.

const contract = require('../graphContract.json');
const { checkFields } = require('../../lib/checkFields');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const ruleName = 'recordFields';

const valueTypeByContractType = {
	string: 'string',
	jsonString: 'string',
	integer: 'wholeNumber',
	boolean: 'boolean',
	stringList: 'stringList',
};

// --------------------------------------------------
// THE CONTRACT'S LISTS, AS checkFields READS THEM

const toEntry = ({ name, type, required }) => ({ fieldName: name, valueType: valueTypeByContractType[type], required });
const toFieldList = (contractFieldList) => contractFieldList.map(toEntry);

const idEntryList = ['stableId', '_id'].map((fieldName) => ({ fieldName, valueType: 'string', required: true }));

// A row has the fields of every check, those of its channel, and of those only its own check's
const attestationFieldList = ({ gate, writtenOnChannel }) => {
	const isItsOwn = ({ channel, gateList }) =>
		channel === 'all' || (channel === writtenOnChannel && (!gateList || gateList.includes(gate)));
	const ownFieldList = contract.attestationFieldList
		.filter(isItsOwn)
		.map((oneField) => toEntry({ ...oneField, required: oneField.channel === 'all' }));
	const hasId = contract.attestationLabelSetByChannel[writtenOnChannel]?.includes('ForgedNode');
	return hasId ? [...ownFieldList, { fieldName: '_id', valueType: 'string', required: true }] : ownFieldList;
};

const fixedList = (contractFieldList) => () => contractFieldList;
const fieldListByLabel = {
	// a graph without vectors says so in embeddingBasis, in place of these two
	GraphProvenance: ({ embeddingBasis }) =>
		toFieldList(contract.passportFieldList).map((entry) =>
			embeddingBasis && ['embeddingModelVersion', 'embeddingDims'].includes(entry.fieldName) ? { ...entry, required: false } : entry,
		),
	ManifestRecipe: fixedList([...idEntryList, ...toFieldList(contract.manifestRecipeFieldList)]),
	RecipeBlock: fixedList([...idEntryList, ...toFieldList(contract.recipeBlockFieldList)]),
	StandardDefinition: fixedList([...idEntryList, ...toFieldList(contract.standardDefinitionFieldList)]),
	UsagePattern: fixedList([...idEntryList, ...toFieldList(contract.usagePatternFieldList)]),
	BuildAttestation: attestationFieldList,
};

// --------------------------------------------------
// ASK AND COMPARE

const cypher = `
	MATCH (n:GraphMeta) WHERE NOT n:SchemaView
	RETURN [label IN labels(n) WHERE label IN $labelList][0] AS label, properties(n) AS properties`;

const checkOneRecord = ({ label, properties }) => {
	const recordName = properties.stableId || label;
	if (!label) {
		return [`${recordName}: a record of no known kind`];
	}
	return checkFields({ fieldList: fieldListByLabel[label](properties), value: properties }).map(
		({ message }) => `${recordName}: ${message}`,
	);
};

const checkRecordFields = ({ graphHandle }, callback) => {
	const parameters = { labelList: Object.keys(fieldListByLabel) };
	graphHandle.runQuery({ cypher, parameters, readOnly: true }, (err, result) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const wrongList = result.rowList.flatMap(checkOneRecord);
		const problem = { ruleName, message: 'records with wrong fields', count: wrongList.length, exampleList: wrongList.slice(0, 10) };
		callback('', { problemList: wrongList.length > 0 ? [problem] : [] });
	});
};

module.exports = { checkRecordFields };
