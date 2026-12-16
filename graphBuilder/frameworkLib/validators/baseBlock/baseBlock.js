'use strict';

const { makeBlockValidator } = require('../lib/makeBlockValidator');
const specification = require('./baseBlock.specification.json');

// validate({ blockBuffer }, callback) -> { problemList }
module.exports = makeBlockValidator({ specification, structureFolder: __dirname });
