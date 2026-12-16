'use strict';

const settings = require('./settings.json');
const { makeTableJudge } = require('./lib/makeTableJudge');

const moduleFunction = () => () => makeTableJudge({ settings });

module.exports = moduleFunction();
