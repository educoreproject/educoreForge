'use strict';

// The table judge at a dollar a question. Its table is another one, so its answers are kept apart.

const settings = require('./settings.json');
const { makeTableJudge } = require('../tableJudge/lib/makeTableJudge');

const moduleFunction = () => () => makeTableJudge({ settings });

module.exports = moduleFunction();
