'use strict';

const { checkFields } = require('../lib/checkFields');
const { makeStructureValidator } = require('../lib/makeStructureValidator');
const specification = require('./embedding.specification.json');

const { findProblems } = makeStructureValidator({
	specification,
	fieldList: specification.fieldList,
	structureFolder: __dirname,
});

// The part of an embedding that is known before it is bought.
const addressNameList = ['embeddingModelVersion', 'embeddingDims', 'sourceText'];
const addressFieldList = specification.fieldList.filter(({ fieldName }) => addressNameList.includes(fieldName));

// validateAddress({ address }, callback) -> { problemList }
const validateAddress = ({ address }, callback) =>
	callback('', { problemList: checkFields({ fieldList: addressFieldList, value: address }) });

// validate({ embedding }, callback) -> { problemList }
const validate = ({ embedding }, callback) => callback('', { problemList: findProblems(embedding) });

module.exports = { validate, validateAddress };
