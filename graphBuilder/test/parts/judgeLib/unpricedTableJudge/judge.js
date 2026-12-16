'use strict';

// A table judge that doesn't say what a question costs.

const settings = require('./settings.json');
const { makeTableJudge } = require('../tableJudge/lib/makeTableJudge');

const moduleFunction = () => () => makeTableJudge({ settings });

module.exports = moduleFunction();
