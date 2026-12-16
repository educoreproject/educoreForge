'use strict';

// An error begins with the names of the modules it came through. A person needs the sentence first, so
// the names go on a line of their own below it.

const wordError = (err) => {
	const [moduleText] = err.match(/^(?:[A-Za-z][A-Za-z0-9-]*: )+/) || [''];
	const sentence = err.slice(moduleText.length);
	return moduleText ? `${sentence}\n(${moduleText.slice(0, -': '.length).split(': ').join(' > ')})` : err;
};

module.exports = { wordError };
