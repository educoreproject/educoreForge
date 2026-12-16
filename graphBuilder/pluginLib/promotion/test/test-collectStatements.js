'use strict';

const collectStatements = require('../collectStatements');
const { checkEqual, finish } = require('../../../test/testKit');

const listKeys = ({ statementByKey }) => [...statementByKey.keys()];

const statements = collectStatements();
statements.addKey(['cell', 1, 'a'], { omittedKind: 'note' });
statements.addOnce(['cell', 1, 'a']);
statements.addOnce(['cell', 2, 'b']);
checkEqual('once each', listKeys(statements), ['cell|1|a', 'cell|2|b']);
checkEqual('the first stays', statements.statementByKey.get('cell|1|a').omittedKind, 'note');
checkEqual('no faults', statements.describeFaults({ where: 'the source' }), '');
statements.addKey(['cell', 2, 'b']);
checkEqual('the same twice is a fault', statements.faultList.length, 1);
checkEqual('and said', statements.describeFaults({ where: 'the source' }).split('\n')[0], '1 faults in the source:');

const unreadOfNode = (propertyByName) => {
	const collected = collectStatements();
	collected.addUnreadOfNode({ node: { stableId: 'p:a', propertyByName }, stableUriPropertyName: 'pUri', readNameList: ['name'] });
	return listKeys(collected);
};
checkEqual('all is read', unreadOfNode({ name: 'a', pUri: 'p:a', depth: 2, searchText: 'a' }), []);
checkEqual('another URI, and a new property', unreadOfNode({ pUri: 'p:b', size: 3 }), ['unread|p:a|pUri|"p:b"', 'unread|p:a|size|3']);

const unreadOfEdge = (propertyByName, changed) => {
	const collected = collectStatements();
	const edge = { edgeType: 'HAS', fromStableId: 'a', toStableId: 'b', propertyByName };
	collected.addUnreadOfEdge({ edge, readNameList: ['locator'], ...changed });
	return listKeys(collected);
};
checkEqual('a usual edge', unreadOfEdge({ provenanceTier: 'structural', locator: 'x' }), []);
checkEqual('an edge of the other tier', unreadOfEdge({ provenanceTier: 'structural' }, { provenanceTier: 'stated' }), [
	'unread|HAS a b|provenanceTier|"structural"',
]);
checkEqual('a new property', unreadOfEdge({ provenanceTier: 'structural', size: 1 }), ['unread|HAS a b|size|1']);

finish();
