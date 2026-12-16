'use strict';

// May a graph be called gold, or demo? If so it gets the name. This is the only tool that knows what gold is. It works from
// the graph and the publishers' files, and never opens the store.

const { validate } = require('../../frameworkLib/validators/graph/graph');
const { mayTearDown } = require('./lib/graphKinds');
const { promoteGraph } = require('./lib/promoteGraph');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin, listPlugins, graphAccess, settings }) => {
		const standardKeyList = listPlugins({ pluginKind: 'forge' });
		const promote = promoteGraph({ callPlugin, standardKeyList, graphAccess, settings, validateGraph: validate });
		const actionByName = { promote, mayTearDown };

		const run = ({ actionName, ...request }, callback) => {
			actionByName[actionName](request, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				callback('', result);
			});
		};

		return { run };
	};

module.exports = moduleFunction({ moduleName });
