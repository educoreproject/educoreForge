'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// replayDigestComparison.js — PURE: which digests a frozen decision block recorded about the inputs it was judged over,
// compared with the same digests recomputed from the bytes on disk at replay (F-45, F-17a; Build 22 part 1).
//
//   REPLAY_COMPARED_DIGEST_LIST   the header members replay recomputes and compares, each with what its null means
//   replayDigestDriftListFor({ frozenHeader, runDigestByHeaderName }) → { driftList } | { error }
//       driftList holds one named entry per digest that does not match; empty when every digest matches
//
// THREE OUTCOMES PER DIGEST, NEVER TWO. Equal (both the same digest, or both null because the bridge declares no such
// input) passes. Different names the digest, the frozen value and the found value. A header that does not carry the
// member at all says "not recorded in this block" as its own case: absent is neither treated as equal nor reported as an
// ordinary difference. (Every block in the store of record carries both members today, 52 of 52 latest blocks measured
// 2026-11-30, because decisionBlock.js requires them on read; the case is stated so that a block that ever lacks one is
// refused in words that say why.)
//
// The judgment partition file is NOT in this list. Its bytes are pinned by the sha256 its declaration must state
// (judgmentPartition.js declarationReason), and the declaration is pinned by the frozen declarationDigest; replay reads
// the file through readPartitionFile, which refuses bytes that differ from the declared sha256.

const DIGEST_TEXT_PATTERN = /^[0-9a-f]{64}$/;

const REPLAY_COMPARED_DIGEST_LIST = Object.freeze([
	Object.freeze({ headerName: 'subjectScopeDigest', nullMeaning: 'no evaluation scope file declared' }),
	Object.freeze({ headerName: 'remodelTableDigest', nullMeaning: 'no remodel table declared' }),
]);

const isPlainObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
const isDigestOrNull = (candidate) => candidate === null || (typeof candidate === 'string' && DIGEST_TEXT_PATTERN.test(candidate));
const describeDigest = ({ digest, nullMeaning }) => (digest === null ? `null, ${nullMeaning}` : digest);

const replayDigestDriftListFor = ({ frozenHeader, runDigestByHeaderName }) => {
	if (!isPlainObject(frozenHeader) || !isPlainObject(runDigestByHeaderName)) {
		return { error: `${moduleName}: replayDigestDriftListFor needs frozenHeader and runDigestByHeaderName as objects` };
	}
	const unsuppliedEntry = REPLAY_COMPARED_DIGEST_LIST.find((oneEntry) => !isDigestOrNull(runDigestByHeaderName[oneEntry.headerName]));
	if (unsuppliedEntry !== undefined) {
		return { error: `${moduleName}: the run supplied ${JSON.stringify(runDigestByHeaderName[unsuppliedEntry.headerName])} for ${unsuppliedEntry.headerName}; replay compares a 64-hex sha256 or null, never a missing value` };
	}
	const driftList = [];
	REPLAY_COMPARED_DIGEST_LIST.forEach((oneEntry) => {
		const runDigest = runDigestByHeaderName[oneEntry.headerName];
		const runText = describeDigest({ digest: runDigest, nullMeaning: oneEntry.nullMeaning });
		if (!Object.prototype.hasOwnProperty.call(frozenHeader, oneEntry.headerName)) {
			driftList.push(`${oneEntry.headerName} not recorded in this block (run ${runText})`);
			return;
		}
		const frozenDigest = frozenHeader[oneEntry.headerName];
		if (frozenDigest === runDigest) {
			return;
		}
		driftList.push(`${oneEntry.headerName} (block ${describeDigest({ digest: frozenDigest, nullMeaning: oneEntry.nullMeaning })}, run ${runText})`);
	});
	return { driftList };
};

module.exports = {
	REPLAY_COMPARED_DIGEST_LIST,
	replayDigestDriftListFor,
	moduleName,
};
