'use strict';

// A table judge that may cost a dollar, and lists no call.

const settings = require('./settings.json');
const { makeTableJudge } = require('../tableJudge/lib/makeTableJudge');

const moduleFunction = () => () => makeTableJudge({ settings });

module.exports = moduleFunction();
