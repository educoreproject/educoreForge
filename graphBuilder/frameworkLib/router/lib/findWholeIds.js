'use strict';

// A person may give the first characters of an ID. The store finds the rest.

const { runAtMost } = require('../../runAtMost');

// findWholeIds({ stores, kind, shortIdList }, callback) -> the whole IDs, in the same order
const findWholeIds = ({ stores, kind, shortIdList }, callback) => {
	const worker = (shortId, done) => stores.findId({ kind, shortId }, done);
	runAtMost({ limit: 1, itemList: shortIdList, worker }, callback);
};

// The manifest a command names, or undefined if it names none.
const findManifestId = ({ stores, shortId }, callback) => {
	const shortIdList = shortId === undefined ? [] : [shortId];
	findWholeIds({ stores, kind: 'manifest', shortIdList }, (err, [manifestId] = []) => callback(err, manifestId));
};

module.exports = { findWholeIds, findManifestId };
