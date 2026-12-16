'use strict';

// SQLite throws. This is where what it throws becomes an error for the callback. The callback is
// called outside the try, so that a fault in a later step is never taken for one of the database's.

const attempt = ({ doing, work }, callback) => {
	let result;
	let fault = '';
	try {
		result = work();
	} catch (err) {
		fault = `${doing}: ${err.message}`;
	}
	if (fault) {
		callback(fault);
		return;
	}
	callback('', result);
};

// All or nothing. The work returns { refusal } when what it was given doesn't fit what is stored,
// and then nothing is saved.

const attemptTransaction = ({ database, doing, work }, callback) => {
	const workInTransaction = () => {
		database.exec('BEGIN IMMEDIATE');
		const outcome = work();
		database.exec(outcome.refusal ? 'ROLLBACK' : 'COMMIT');
		return outcome;
	};

	attempt({ doing, work: workInTransaction }, (err, outcome) => {
		if (err) {
			if (database.inTransaction) {
				database.exec('ROLLBACK');
			}
			callback(err);
			return;
		}
		if (outcome.refusal) {
			callback(`${doing}: ${outcome.refusal}`);
			return;
		}
		callback('', outcome);
	});
};

module.exports = { attempt, attemptTransaction };
