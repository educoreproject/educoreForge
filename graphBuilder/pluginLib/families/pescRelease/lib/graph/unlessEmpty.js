'use strict';

// Null for what holds nothing, so that it doesn't become a property.

const textUnlessBlank = (text) => (text.trim() === '' ? null : text);

const jsonUnlessEmpty = (value) => (Object.keys(value).length === 0 ? null : JSON.stringify(value));

module.exports = { textUnlessBlank, jsonUnlessEmpty };
