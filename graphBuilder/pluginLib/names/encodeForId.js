'use strict';

// A code may be any text, or a number. This writes it as part of an ID: 'dark (very)' gives 'dark%20%28very%29'.

const percentCode = (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`;

// encodeURIComponent leaves !'()* as they are
const encodeCharacter = (character) =>
	/[A-Za-z0-9@_$.:-]/.test(character) ? character : encodeURIComponent(character).replace(/[!'()*]/g, percentCode);

// Array.from keeps a character outside the basic plane whole
const encodeForId = (text) => Array.from(String(text)).map(encodeCharacter).join('');

module.exports = encodeForId;
