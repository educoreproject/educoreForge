'use strict';

// The tool as the router makes it. It stops here when the router doesn't hand over something that it needs.

const { openTools } = require('../../../frameworkLib/router/lib/openTools');
const commandTable = require('../../../frameworkLib/router/commandTable.json');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

process.global = { xLog: { status: () => {}, error: () => {} } };

const command = { spendLimit: 0, ...commandTable.commandList.find(({ commandName }) => commandName === 'promote') };
const settings = {
	plugins: { extraPluginFolderList: [] },
	graph: { neo4jImage: 'none', portSearchStart: 1, portSearchSpan: 1, readyTimeoutSeconds: 1 },
	promotion: { promotionResultFolder: '/nowhere' },
};

openTools({ command, settings, stores: {} }, (openError, opened) => {
	checkEqual('the router makes it', openError, '');
	const { promotion } = opened.toolByName;

	promotion.run({ actionName: 'mayTearDown', graphName: 'GOLD_a' }, (err, result) => {
		checkEqual('it answers for another tool', [err, result.allowed], ['', false]);

		promotion.run({ actionName: 'promote', graphName: 'DEV_a', newGraphName: 'GOLD_b' }, (promoteError) => {
			checkIncludes('a wrong request', promoteError, 'gold is made from goldEval');
			finish();
		});
	});
});
