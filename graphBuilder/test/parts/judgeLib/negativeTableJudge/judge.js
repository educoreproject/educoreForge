'use strict';

// A table judge that says a question costs less than nothing.

const settings = require('./settings.json');
const { makeTableJudge } = require('../tableJudge/lib/makeTableJudge');

const moduleFunction = () => () => makeTableJudge({ settings });

module.exports = moduleFunction();
