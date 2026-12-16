'use strict';

const { makeStructureValidator } = require('../lib/makeStructureValidator');
const specification = require('./recipe.specification.json');

const { findProblems } = makeStructureValidator({
	specification,
	fieldList: specification.fieldList,
	structureFolder: __dirname,
});

// validate({ recipe }, callback) -> { problemList }
const validate = ({ recipe }, callback) => callback('', { problemList: findProblems(recipe) });

module.exports = { validate };
