#!/usr/bin/env node
'use strict';

// test-graphReader.js — step 8: the road to the graph, on a stand-in query script (fixtures/fakeQueryScript.sh) that answers
// in Neo4j's HTTP JSON form. No server is touched.
//
// PROVES:
//   (a) keyset paging of 12 rows at 5 a page returns all 12, in order, in 3 pages, each asked once
//   (b) a re-run is served from the local cache: zero further calls
//   (c) a page that overlaps the last (a '>=' query) is refused, nothing merged
//   (d) a server error is returned at once, NOT retried and NOT cached
//   (e) a page size above 5,000 is refused (the brief's ceiling)
//   (f) the server's time is measured when first asked and kept in the cache, so a cached run still reports it
// RED TWINS: the cache bypassed; the ask time not kept; the overlap check dropped; a server error read as an empty answer.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: paged, cached, read-only, no-retry graph reading (stand-in server)
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
const fs = require('fs');
const path = require('path');
const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(TREE_ROOT, 'test', 'testLib', 'harness'))(moduleName);
const { SPIKE_DIRECTORY_PATH, scratchDirectoryPath, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'graphReader.js');
const FAKE_SCRIPT_PATH = path.join(__dirname, 'fixtures', 'fakeQueryScript.sh');
let runCounter = 0;
const callLinesOf = (logPath) => (fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean) : []);

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { makeGraphReader, cypherStringOf } = require(modulePath);
	runCounter += 1;
	const cacheDirectoryPath = path.join(scratchDirectoryPath, `cache-${runCounter}`);
	const logPath = path.join(scratchDirectoryPath, `calls-${runCounter}.log`);
	process.env.FAKE_QUERY_LOG = logPath;
	delete process.env.FAKE_QUERY_MODE;
	const reader = makeGraphReader({ queryScriptPath: FAKE_SCRIPT_PATH, cacheDirectoryPath });
	const goodPageCypher = (afterOrderText, pageRowLimit) => `MATCH (n) WHERE n.id > ${cypherStringOf(afterOrderText)} RETURN n.id, n.n ORDER BY n.id LIMIT ${pageRowLimit}`;
	const overlapPageCypher = (afterOrderText, pageRowLimit) => `MATCH (n) WHERE n.id >= ${cypherStringOf(afterOrderText)} RETURN n.id ORDER BY n.id LIMIT ${pageRowLimit} /*overlap*/`;
	const first = reader.pagedRowListOf({ pageCypherFor: goodPageCypher, orderColumnIndex: 0, pageRowLimit: 5 });
	const callsAfterFirst = callLinesOf(logPath).length;
	const second = reader.pagedRowListOf({ pageCypherFor: goodPageCypher, orderColumnIndex: 0, pageRowLimit: 5 });
	const callsAfterSecond = callLinesOf(logPath).length;
	const overlap = reader.pagedRowListOf({ pageCypherFor: overlapPageCypher, orderColumnIndex: 0, pageRowLimit: 5 });
	process.env.FAKE_QUERY_MODE = 'error';
	const callsBeforeError = callLinesOf(logPath).length;
	const failed = reader.rowListOf('MATCH (n) RETURN n /*error*/');
	const callsAfterError = callLinesOf(logPath).length;
	const failedAgain = reader.rowListOf('MATCH (n) RETURN n /*error*/');
	delete process.env.FAKE_QUERY_MODE;
	const tooLarge = reader.pagedRowListOf({ pageCypherFor: goodPageCypher, orderColumnIndex: 0, pageRowLimit: 5001 });
	return [
		check('12 rows paged at 5 come back whole and in order, in 3 pages', first.rowList && first.rowList.length === 12 && first.pageCount === 3 && first.rowList.map((row) => row[0]).join(',') === Array.from({ length: 12 }, (u, i) => `row${String(i + 1).padStart(2, '0')}`).join(','), JSON.stringify(first)),
		check('each page was asked of the server once', callsAfterFirst === 3, `calls ${callsAfterFirst}`),
		check('a re-run is served from the cache: no further call', callsAfterSecond === 3 && second.rowList.length === 12, `calls ${callsAfterSecond}`),
		check('the server time is measured on first asking and kept for a cached re-run', typeof first.askSecondsTotal === 'number' && first.unrecordedPageCount === 0 && second.cachedPageCount === 3 && second.unrecordedPageCount === 0 && second.askSecondsTotal === first.askSecondsTotal, JSON.stringify({ first: [first.askSecondsTotal, first.unrecordedPageCount, first.cachedPageCount], second: [second.askSecondsTotal, second.unrecordedPageCount, second.cachedPageCount] })),
		check('an overlapping page is refused, nothing merged', /not strictly after/.test(overlap.error || ''), JSON.stringify(overlap).slice(0, 400)),
		check('a server error is returned at once', /answered with errors/.test(failed.error || ''), JSON.stringify(failed).slice(0, 400)),
		check('a server error is asked once per call, never retried in a loop', callsAfterError - callsBeforeError === 1, `calls ${callsAfterError - callsBeforeError}`),
		check('a server error is not cached', failedAgain.error !== undefined && callLinesOf(logPath).length === callsAfterError + 1, JSON.stringify(failedAgain).slice(0, 300)),
		check('a page above 5,000 rows is refused', /pageRowLimit of 1 to 5000/.test(tooLarge.error || ''), JSON.stringify(tooLarge)),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'cacheBypassed', fromText: 'if (fs.existsSync(cacheFilePath)) {', toText: 'if (false) {', expectRedLabel: 'a re-run is served from the cache: no further call' },
		{ twinName: 'askTimeNotKept', fromText: 'JSON.stringify({ cypherText, askedAt: new Date().toISOString(), askSeconds, rowList })', toText: 'JSON.stringify({ cypherText, askedAt: new Date().toISOString(), rowList })', expectRedLabel: 'the server time is measured on first asking and kept for a cached re-run' },
		{ twinName: 'overlapAccepted', fromText: "if (typeof orderText !== 'string' || !(orderText > previousOrderText)) {", toText: "if (typeof orderText !== 'string') {", expectRedLabel: 'an overlapping page is refused, nothing merged' },
		{ twinName: 'errorReadAsEmpty', fromText: 'if (!Array.isArray(answer.errors) || answer.errors.length !== 0 || !Array.isArray(answer.results)', toText: 'if (!Array.isArray(answer.results)', expectRedLabel: 'a server error is returned at once' },
	],
});
harness.report();
