'use strict';

const Database = require('better-sqlite3');
const { checkEqual, finish } = require('../../../test/testKit');
const { attempt, attemptTransaction } = require('../lib/attempt');

const database = new Database(':memory:');
database.exec('CREATE TABLE things (name TEXT)');
const addThing = () => database.prepare("INSERT INTO things VALUES ('a')").run();
const countThings = () => database.prepare('SELECT count(*) FROM things').pluck().get();
const throwFault = () => {
	throw new Error('broken');
};

attempt({ doing: 'counting', work: countThings }, (err, result) => checkEqual('a result', [err, result], ['', 0]));
attempt({ doing: 'counting', work: throwFault }, (err) => checkEqual('a fault', err, 'counting: broken'));

const addAndThrow = () => {
	addThing();
	throwFault();
};
const addAndRefuse = () => {
	addThing();
	return { refusal: 'it does not fit' };
};
const addAndSay = () => {
	addThing();
	return { added: 1 };
};

attemptTransaction({ database, doing: 'adding', work: addAndThrow }, (err) =>
	checkEqual('a fault saves nothing', [err, countThings()], ['adding: broken', 0]),
);
attemptTransaction({ database, doing: 'adding', work: addAndRefuse }, (err) =>
	checkEqual('a refusal saves nothing', [err, countThings()], ['adding: it does not fit', 0]),
);
attemptTransaction({ database, doing: 'adding', work: addAndSay }, (err, outcome) =>
	checkEqual('all is saved', [err, outcome, countThings()], ['', { added: 1 }, 1]),
);

finish();
