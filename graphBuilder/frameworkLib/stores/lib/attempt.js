'use strict';

// SQLite throws. This turns what it throws into an error for the callback. The callback is called
// outside the try, so that a fault in a later step is never taken for one of the database's.

const attempt = ({ doing, work }, callback) => {
	let result;
	let problem = '';
	try {
		result = work();
	} catch (err) {
		problem = `${doing}: ${err.message}`;
	}
	if (problem) {
		callback(problem);
		return;
	}
	callback('', result);
};

module.exports = { attempt };
