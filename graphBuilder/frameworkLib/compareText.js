'use strict';

// The order of two texts, for sort: as JavaScript compares them, never by a language's rules.
const compareText = (first, second) => (first < second ? -1 : first > second ? 1 : 0);

module.exports = { compareText };
