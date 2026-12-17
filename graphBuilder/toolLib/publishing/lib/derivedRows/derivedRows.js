'use strict';

// The derived rows of the published address file, worked out from the record rows alone: the same
// block always gives the same rows. One module for each table; these two walk a block once.

const { schemaBlockRows } = require('./schemaBlockRows');
const { decisionBlockRows } = require('./decisionBlockRows');
const { layerVersionCountRows, curatedAssertionIdRows, countsOfDecisionText } = require('./layerVersionRows');

module.exports = { schemaBlockRows, decisionBlockRows, layerVersionCountRows, curatedAssertionIdRows, countsOfDecisionText };
