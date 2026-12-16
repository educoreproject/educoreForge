'use strict';

// The one module that writes and reads the text of a block, whatever its kind.

const { writeBlockText } = require('./lib/writeBlockText');
const { readBlockText, readWholeBlock } = require('./lib/readBlockText');
const { nameBlock } = require('./lib/subjectForms');

const subjectForHeader = ({ header }) => nameBlock({ header }).subject;

module.exports = { writeBlockText, readBlockText, readWholeBlock, subjectForHeader };
