'use strict';

// A person may give the first characters of an ID. The store finds the rest.

const { runAtMost } = require('../../runAtMost');

// findWholeIds({ stores, kind, shortIdList }, callback) -> the whole IDs, in the same order
const otherKind = { block: 'manifest', manifest: 'block' };

const findWholeIds = ({ stores, kind, shortIdList }, callback) => {
	const worker = (givenId, done) => {
		const shortId = givenId.toLowerCase();
		stores.findId({ kind, shortId }, (err, wholeId) => {
			if (!err) {
				done('', wholeId);
				return;
			}
			stores.findId({ kind: otherKind[kind], shortId }, (otherErr) =>
				done(otherErr ? err : `${err}. But there is a ${otherKind[kind]}`),
			);
		});
	};
	runAtMost({ limit: 1, itemList: shortIdList, worker }, callback);
};

// The manifest a command names, or undefined if it names none.
const findManifestId = ({ stores, shortId }, callback) => {
	const shortIdList = shortId === undefined ? [] : [shortId];
	findWholeIds({ stores, kind: 'manifest', shortIdList }, (err, [manifestId] = []) => callback(err, manifestId));
};

module.exports = { findWholeIds, findManifestId };
