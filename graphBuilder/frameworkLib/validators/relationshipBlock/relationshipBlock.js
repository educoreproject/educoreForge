'use strict';

const { makeBlockValidator } = require('../lib/makeBlockValidator');
const specification = require('./relationshipBlock.specification.json');

// validate({ blockBuffer }, callback) -> { problemList }
module.exports = makeBlockValidator({ specification, structureFolder: __dirname });
