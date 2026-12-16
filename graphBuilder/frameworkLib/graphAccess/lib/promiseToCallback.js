'use strict';

// The Neo4j driver gives promises. This turns one into a callback.
//
// The callback is called outside the promise. An error thrown by whoever is called back would
// otherwise come back here, looking like an error of the driver's.

const promiseToCallback = (promise, callback) => {
	promise.then(
		(result) => setImmediate(callback, '', result),
		(error) => setImmediate(callback, error.message),
	);
};

module.exports = { promiseToCallback };
