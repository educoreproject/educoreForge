'use strict';

// Writes a path as words, for searching: Demographics/BirthDate is "Demographics / Birth Date".
//
// A space goes between a small letter or a digit and a capital: W4Date is "W4 Date". It also goes
// before the last of several capitals, when a small letter follows: LEAInfo is "LEA Info". But an s
// that ends a word belongs to the capitals before it: OtherLEAs is "Other LEAs".

const smallThenCapital = /(?<=[a-z0-9])(?=[A-Z])/g;
const capitalsThenWord = /(?<=[A-Z])(?=[A-Z][a-z])(?![A-Z]s(?:$|[A-Z]))/g;

// The capitals come first: the rule of the s must see the letter after it, not a space put there.
const makeWords = (pathPart) =>
	pathPart.replace(/^@/, '').replace(/_/g, ' ').replace(capitalsThenWord, ' ').replace(smallThenCapital, ' ');

const makeReadablePath = (relativePath) => relativePath.split('/').map(makeWords).join(' / ');

module.exports = { makeReadablePath };
