'use strict';

const { makeStructureValidator } = require('../lib/makeStructureValidator');
const specification = require('./manifest.specification.json');

const { manifestFieldList, memberFieldList } = specification;
const memberListEntry = { fieldName: 'memberList', valueType: 'objectList', required: true, fieldList: memberFieldList };

const { findProblems } = makeStructureValidator({
	specification,
	fieldList: [...manifestFieldList, memberListEntry],
	structureFolder: __dirname,
});

// validate({ manifest }, callback) -> { problemList }
const validate = ({ manifest }, callback) => callback('', { problemList: findProblems(manifest) });

module.exports = { validate };
