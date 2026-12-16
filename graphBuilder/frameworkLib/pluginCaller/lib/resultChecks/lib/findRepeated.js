'use strict';

// The members of a list that were in it before.

const findRepeated = (list) => {
	const seen = new Set();
	return list.filter((member) => seen.size === seen.add(member).size);
};

module.exports = { findRepeated };
