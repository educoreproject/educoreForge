'use strict';

// The table judge that says only what it has: it called nobody, and it has no probabilities.

const settings = require('./settings.json');
const { makeTableJudge } = require('../tableJudge/lib/makeTableJudge');

const moduleFunction = () => () => makeTableJudge({ settings });

module.exports = moduleFunction();
