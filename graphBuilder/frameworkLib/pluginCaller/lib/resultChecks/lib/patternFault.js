'use strict';

// Says whether a text is a valid regular expression. The only way to learn it is to try.

const { tryToRun } = require('../../callMethod');

const patternFault = (pattern) =>
	tryToRun(() => new RegExp(pattern)).thrownText && `${pattern} is not a valid expression`;

module.exports = { patternFault };
