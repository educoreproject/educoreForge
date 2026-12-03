#!/usr/bin/env node
'use strict';

// test-stubResolverServer.js — F-8 (R11-M5, the request crash guard): one request whose resolution throws answers an error and never
// ends the resolver process. The throw is the one the review named (findings/X02-bugRegister.md, R11-M5): a writer holds uriContract's
// exclusive lock, a request's read waits out better-sqlite3's busy timeout and throws SQLITE_BUSY. The test holds that lock on a temp
// uriContract through a raw handle, asks the server for an agent (a read), releases the lock, and asks again: the first answer is a 500
// naming the failure, the second is the agent, and the same server process answered both.
//
// Run: node lib/edc-uri/test/test-stubResolverServer.js

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const helpText = () => `
NAME
     ${moduleName} -- the stub resolver server survives a request that throws (F-8 R11-M5)

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

DESCRIPTION
     Creates a temp uriContract holding one agent, serves it with lib/edc-uri/stubResolverServer.js, and proves a request whose
     read throws (SQLITE_BUSY under a held exclusive lock) answers 500 by name while the process lives on to answer the next
     request 200. No docker, no spend. About 6 seconds: the busy timeout is better-sqlite3's own 5 seconds.

EXIT STATUS
     0 all assertions passed;  1 at least one failed.
`;

require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const harness = require('../../../test/testLib/harness')(moduleName);
const uriContractLib = require('../../uri-contract/uriContract');
const Database = require('../../../node_modules/better-sqlite3');

const STUB_SERVER = path.join(__dirname, '..', 'stubResolverServer.js');
const ORGANISATION_IRI = 'https://w3id.org/EDUcore/agent/org/educore';
const AGENT_PATH = '/EDUcore/agent/org/educore';
// the conjuncts this suite must run: a dropped callback leaves the tally short, and the last gate says so
const EXPECTED_CONJUNCT_COUNT = 5;
let conjunctCount = 0;
const counted = (assertion) => (...argumentList) => {
	conjunctCount += 1;
	assertion(...argumentList);
};
const ok = counted(harness.ok);
const equal = counted(harness.equal);
const match = counted(harness.match);

const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'test-stubResolverServer-'));
const uriContractFilePath = path.join(scratchDirPath, 'uriContract.sqlite');
const created = uriContractLib.openUriContractFile({ uriContractFilePath, accessMode: 'create', writerActionName: 'seedUriContractFromRegistryJson' });
const appended = created.error ? created : created.uriContract.appendAgent({ agentIri: ORGANISATION_IRI, agentKind: 'organisation', displayName: 'EDUcore', note: 'the registration authority' });
if (!created.error) {
	created.uriContract.close();
}
if (appended.error) {
	harness.ok('the temp uriContract is created with one agent', false, appended.error);
	harness.report();
}

harness.section('F-8 R11-M5: a request that throws answers an error; the process lives on');
const port = 20000 + ((process.pid + 7) % 20000);
const serverOutput = { text: '' };
const server = spawn('node', [STUB_SERVER, `--port=${port}`, `--uriContractFilePath=${uriContractFilePath}`], { stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.on('data', (chunk) => (serverOutput.text += chunk));
server.stderr.on('data', (chunk) => (serverOutput.text += chunk));
// the server dies with this test however it ends (no server survives a run)
process.on('exit', () => server.kill());

// fetchAgent(done) → done('', { httpStatus, body }) | done(requestErrorText): one GET of the agent address
const fetchAgent = (done) => {
	http.get({ host: '127.0.0.1', port, path: AGENT_PATH }, (response) => {
		let bodyText = '';
		response.on('data', (chunk) => (bodyText += chunk));
		response.on('end', () => done('', { httpStatus: response.statusCode, bodyText }));
	}).on('error', (requestError) => done(requestError.message));
};

const finish = () => {
	equal(`all ${EXPECTED_CONJUNCT_COUNT} conjuncts ran (a dropped callback cannot pass)`, conjunctCount + 1, EXPECTED_CONJUNCT_COUNT);
	server.kill();
	fs.rmSync(scratchDirPath, { recursive: true, force: true });
	harness.report();
};

// the server prints its listening line once it is ready; wait for it rather than for a fixed time
const whenListening = (done, attemptCount) => {
	if (serverOutput.text.indexOf('listening') !== -1) {
		done();
		return;
	}
	if (attemptCount > 100) {
		ok('the stub server starts and listens', false, serverOutput.text);
		finish();
		return;
	}
	setTimeout(() => whenListening(done, attemptCount + 1), 100);
};

whenListening(() => {
	fetchAgent((beforeError, beforeAnswer) => {
		equal('control: with no lock held, the agent answers 200', beforeError || beforeAnswer.httpStatus, 200);
		const lockHandle = new Database(uriContractFilePath, { fileMustExist: true });
		lockHandle.exec('BEGIN EXCLUSIVE');
		fetchAgent((lockedError, lockedAnswer) => {
			lockHandle.exec('COMMIT');
			lockHandle.close();
			equal('a request whose read throws (SQLITE_BUSY under a held exclusive lock) answers 500, not a dropped connection', lockedError || lockedAnswer.httpStatus, 500);
			match('…its body names the failure', lockedError ? '' : lockedAnswer.bodyText, /database is locked/);
			fetchAgent((afterError, afterAnswer) => {
				equal('the SAME server process answers the next request 200 (the throw did not end it)', afterError || afterAnswer.httpStatus, 200);
				finish();
			});
		});
	});
}, 0);
