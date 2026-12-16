'use strict';

// One name as a part of a JSON pointer.
const escapePointer = (segment) => segment.replace(/~/g, '~0').replace(/\//g, '~1');

module.exports = escapePointer;
