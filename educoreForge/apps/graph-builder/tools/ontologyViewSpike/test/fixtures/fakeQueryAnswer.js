'use strict';
// fakeQueryAnswer.js — answers a paged Cypher statement from twelve canned rows ['row01', 1] .. ['row12', 12], honouring
// "> '<after>'" or ">= '<after>'" and "LIMIT n" as the real server would. FAKE_QUERY_MODE=error answers with a server error.
// Each call appends one line to FAKE_QUERY_LOG, so a test can count the calls that reached the "server".
const fs = require('fs');
const cypherText = process.argv[2] || '';
if (process.env.FAKE_QUERY_LOG) {
	fs.appendFileSync(process.env.FAKE_QUERY_LOG, `${cypherText.replace(/\n/g, ' ')}\n`);
}
if (process.env.FAKE_QUERY_MODE === 'error') {
	process.stdout.write(JSON.stringify({ results: [{ columns: ['id'], data: [] }], errors: [{ code: 'Neo.ClientError.Fake', message: 'planted server error' }] }));
	process.exit(0);
}
const rowList = Array.from({ length: 12 }, (unused, rowIndex) => [`row${String(rowIndex + 1).padStart(2, '0')}`, rowIndex + 1]);
const afterMatch = cypherText.match(/(>=?)\s*'([^']*)'/);
const limitMatch = cypherText.match(/LIMIT (\d+)/);
const keptList = rowList.filter((oneRow) => (afterMatch ? (afterMatch[1] === '>=' ? oneRow[0] >= afterMatch[2] : oneRow[0] > afterMatch[2]) : true)).slice(0, limitMatch ? Number(limitMatch[1]) : 1000);
process.stdout.write(JSON.stringify({ results: [{ columns: ['id', 'n'], data: keptList.map((row) => ({ row, meta: [] })) }], errors: [] }));
