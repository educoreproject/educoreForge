'use strict';

// Calls one function that isn't ours, and turns whatever it does into one ordinary callback.
// This is the only place in the program that catches what others throw.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

//START OF moduleFunction() ============================================================

const moduleFunction = ({ moduleName } = {}) => {
	// --------------------------------------------------
	// WHAT WAS THROWN, IN ONE LINE WITH ITS FILE AND LINE

	const describeThrown = (thrown) => {
		if (!(thrown instanceof Error)) {
			return `threw ${String(thrown)}`;
		}
		const [place = 'an unknown place'] = String(thrown.stack).match(/\/[^\n()]+?:\d+/) || [];
		const [firstLine] = thrown.message.split('\n');
		return `threw ${thrown.name}: ${firstLine} (${place})`;
	};

	// --------------------------------------------------
	// tryToRun(someFunction) -> { thrownText, result }

	const tryToRun = (someFunction) => {
		try {
			return { thrownText: '', result: someFunction() };
		} catch (thrown) {
			return { thrownText: describeThrown(thrown), result: undefined };
		}
	};

	// --------------------------------------------------
	// callMethod({ method, request, where }, callback)
	// An answer that comes while the method is still running is kept until it has returned. So an
	// error in our own code, further on, is never taken for the plugin's.

	const callMethod = ({ method, request, where }, callback) => {
		const answerList = [];
		let isRunning = true;
		let isSettled = false;

		const settle = (err, result) => {
			isSettled = true;
			callback(err ? `${where}: ${err}` : '', result);
		};

		const takeAnswer = (err, result) => {
			answerList.push({ err, result });
			if (isRunning) {
				return;
			}
			if (isSettled) {
				process.global.xLog.error(`${where}: called back again after it had answered. The second answer is ignored`);
				return;
			}
			settle(err, result);
		};

		const { thrownText } = tryToRun(() => method(request, takeAnswer));
		isRunning = false;

		if (thrownText) {
			settle(thrownText);
			return;
		}
		if (answerList.length > 1) {
			settle(`called back ${answerList.length} times`);
			return;
		}
		if (answerList.length === 1) {
			settle(answerList[0].err, answerList[0].result);
		}
	};

	return { callMethod, tryToRun };
};

//END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
