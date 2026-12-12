'use strict';

// graphReader.js — the spike's only road to the graph: one Cypher statement at a time through the query script (demoQ.sh:
// HTTP, Access-Mode: READ, password read on the server and never seen here), each answer cached on local disk so a re-run
// does not ask the server again. Synchronous and sequential by construction: never two queries at once.
//
//   makeGraphReader({ queryScriptPath, cacheDirectoryPath }) → { rowListOf(cypherText), pagedRowListOf({...}), callCountOf() }
//   rowListOf(cypherText) → { rowList, fromCache, askSeconds } | { error }
//       askSeconds is the server's time measured when the statement was FIRST asked, kept in the cache beside the answer, so
//       a run served from the cache still reports what the server took (undefined for answers cached before it was kept).
//       An answer carrying errors, or no answer, is an ERROR returned at once: NO RETRY (the brief: stop and tell the
//       supervisor if the server errs twice; this reader errs once and stops). Only a clean answer is cached.
//   pagedRowListOf({ pageCypherFor(afterOrderText, pageRowLimit), orderColumnIndex, pageRowLimit })
//       → { rowList, pageCount, cachedPageCount, askSecondsTotal, unrecordedPageCount } | { error }
//       KEYSET paging on a stable, unique order column: page n+1 asks for rows strictly after the last order value of page n.
//       A page that does not strictly increase from the last (an overlap or a reorder) is refused, never merged.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const makeGraphReader = ({ queryScriptPath, cacheDirectoryPath } = {}) => {
	if (typeof queryScriptPath !== 'string' || !fs.existsSync(queryScriptPath)) {
		return { error: `graphReader REFUSED: the query script ${JSON.stringify(queryScriptPath)} is not on disk` };
	}
	if (typeof cacheDirectoryPath !== 'string' || cacheDirectoryPath.length === 0) {
		return { error: 'graphReader REFUSED: cacheDirectoryPath is required; there is no default' };
	}
	fs.mkdirSync(cacheDirectoryPath, { recursive: true });
	let callCount = 0;

	const rowListOf = (cypherText) => {
		const cacheFilePath = path.join(cacheDirectoryPath, `${crypto.createHash('sha256').update(cypherText, 'utf8').digest('hex')}.json`);
		if (fs.existsSync(cacheFilePath)) {
			const cached = JSON.parse(fs.readFileSync(cacheFilePath, 'utf8'));
			return { rowList: cached.rowList, fromCache: true, askSeconds: cached.askSeconds };
		}
		callCount += 1;
		const askStart = Date.now();
		const ran = spawnSync(queryScriptPath, [cypherText], { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 180000 });
		const answerText = (ran.stdout || '').trim();
		if (ran.status !== 0 || answerText.indexOf('{') !== 0) {
			return { error: `graphReader: the query script failed (exit ${ran.status}${ran.signal ? `, signal ${ran.signal}` : ''}); no retry. stderr: ${(ran.stderr || '').slice(0, 500)} stdout: ${answerText.slice(0, 300)}` };
		}
		const answer = JSON.parse(answerText);
		if (!Array.isArray(answer.errors) || answer.errors.length !== 0 || !Array.isArray(answer.results) || answer.results.length !== 1) {
			return { error: `graphReader: the server answered with errors; no retry: ${JSON.stringify(answer.errors || answer).slice(0, 800)}` };
		}
		const rowList = answer.results[0].data.map((oneDatum) => oneDatum.row);
		const askSeconds = Math.round((Date.now() - askStart) / 100) / 10;
		fs.writeFileSync(cacheFilePath, JSON.stringify({ cypherText, askedAt: new Date().toISOString(), askSeconds, rowList }));
		return { rowList, fromCache: false, askSeconds };
	};

	const pagedRowListOf = ({ pageCypherFor, orderColumnIndex, pageRowLimit } = {}) => {
		if (typeof pageCypherFor !== 'function' || !Number.isInteger(orderColumnIndex) || !Number.isInteger(pageRowLimit) || pageRowLimit < 1 || pageRowLimit > 5000) {
			return { error: 'graphReader REFUSED: pagedRowListOf needs pageCypherFor, orderColumnIndex and a pageRowLimit of 1 to 5000' };
		}
		const rowList = [];
		let afterOrderText = '';
		let pageCount = 0;
		let cachedPageCount = 0;
		let askSecondsTotal = 0;
		let unrecordedPageCount = 0;
		for (;;) {
			const page = rowListOf(pageCypherFor(afterOrderText, pageRowLimit));
			if (page.error) {
				return { error: `page ${pageCount + 1}: ${page.error}` };
			}
			pageCount += 1;
			cachedPageCount += page.fromCache ? 1 : 0;
			if (typeof page.askSeconds === 'number') {
				askSecondsTotal += page.askSeconds;
			} else {
				unrecordedPageCount += 1;
			}
			let previousOrderText = afterOrderText;
			for (const oneRow of page.rowList) {
				const orderText = oneRow[orderColumnIndex];
				if (typeof orderText !== 'string' || !(orderText > previousOrderText)) {
					return { error: `graphReader REFUSED: page ${pageCount} is not strictly after ${JSON.stringify(previousOrderText)} at ${JSON.stringify(orderText)}: an overlap or a reorder; nothing merged` };
				}
				previousOrderText = orderText;
				rowList.push(oneRow);
			}
			if (page.rowList.length < pageRowLimit) {
				return { rowList, pageCount, cachedPageCount, askSecondsTotal: Math.round(askSecondsTotal * 10) / 10, unrecordedPageCount };
			}
			afterOrderText = previousOrderText;
		}
	};

	return { rowListOf, pagedRowListOf, callCountOf: () => callCount };
};

// cypherStringOf — a value placed into Cypher text as a string literal (demoQ.sh takes a bare statement, no parameters)
const cypherStringOf = (text) => `'${String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

module.exports = { makeGraphReader, cypherStringOf };
