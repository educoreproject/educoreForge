'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// gold-eval-graph-reader.js — how -goldEvalCheck opens a running graph to read it (guardFixes Build 19). Moved out of
// actions.js unchanged so the inventory gate and the carried-block gate read live graphs through ONE opener, and so their
// verb-level tests can stand a fixture reader in its place without a container.
//
//   openGraphReader({ containerName }, callback(openError, { runCypher({ cypherText }, cb(cypherError, rowObjectList)), closeAll(cb) }))
//
// The session is READ mode; the bolt port and credential are read from the container (lib/graph-connection/containerBolt).

const path = require('path');

const openGraphReader = ({ containerName }, openCallback) => {
	const neo4j = require('neo4j-driver');
	require(path.join(__dirname, '..', '..', '..', 'lib', 'graph-connection', 'containerBolt')).resolveContainerBolt({ containerName }, (resolveError, resolved) => {
		if (resolveError) {
			openCallback(resolveError);
			return;
		}
		const driver = neo4j.driver(resolved.boltUrl, neo4j.auth.basic('neo4j', resolved.password), { encrypted: false });
		const session = driver.session({ defaultAccessMode: neo4j.session.READ });
		const runCypher = ({ cypherText }, cypherCallback) =>
			session.run(cypherText).then((cypherResult) => cypherCallback('', cypherResult.records.map((oneRecord) => oneRecord.toObject())), (cypherError) => cypherCallback(cypherError.message));
		openCallback('', { runCypher, closeAll: (closeCallback) => session.close().then(() => driver.close(), () => driver.close()).then(() => closeCallback(), () => closeCallback()) });
	});
};

module.exports = { openGraphReader, moduleName };
