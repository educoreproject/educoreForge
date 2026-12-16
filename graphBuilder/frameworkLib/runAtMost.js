'use strict';

// Does a list of things, a few at a time.
//
//     runAtMost({ limit, itemList, worker }, callback)
//     worker(item, callback)
//
// The results come in the list's order, whichever finished first. After an error nothing new is
// started. Those that are open may finish, because a paid answer may be among them; then the first
// error is given, with the results there are.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

//START OF moduleFunction() ============================================================

const moduleFunction = ({ moduleName } = {}) => {
	const runAtMost = ({ limit, itemList, worker }, callback) => {
		const resultList = new Array(itemList.length);
		let nextIndex = 0;
		let openCount = 0;
		let firstError = '';
		let isStarting = false;

		const startMore = () => {
			// A worker that answers at once comes back here while the loop is still running.
			// The loop goes on by itself, so a long list doesn't fill the call stack.
			if (isStarting) {
				return;
			}
			isStarting = true;
			while (!firstError && openCount < limit && nextIndex < itemList.length) {
				startOne(nextIndex);
				nextIndex += 1;
			}
			isStarting = false;

			if (openCount === 0) {
				callback(firstError, resultList);
			}
		};

		const startOne = (index) => {
			openCount += 1;
			worker(itemList[index], (err, result) => {
				openCount -= 1;
				firstError = firstError || err || '';
				resultList[index] = result;
				startMore();
			});
		};

		startMore();
	};

	return { runAtMost };
};

//END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
