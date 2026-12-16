'use strict';

// A connection to one graph. `runQuery` is the only way to it, here and everywhere else.

const neo4j = require('neo4j-driver');
const { promiseToCallback } = require('./promiseToCallback');

const connectionTimeoutMilliseconds = 5000;

const connect = ({ boltUrl, userName, password }) => {
	// whole numbers come back as plain numbers
	const driver = neo4j.driver(boltUrl, neo4j.auth.basic(userName, password), {
		disableLosslessIntegers: true,
		connectionTimeout: connectionTimeoutMilliseconds,
	});

	// A query gives values: properties(n), never n itself. A number in `parameters` is stored as a decimal
	// number; toGraphValues makes the integers.
	const runQuery = ({ cypher, parameters, readOnly }, callback) => {
		const session = driver.session({ defaultAccessMode: readOnly ? neo4j.session.READ : neo4j.session.WRITE });

		promiseToCallback(session.run(cypher, parameters), (err, result) => {
			promiseToCallback(session.close(), (closeErr) => {
				if (err || closeErr) {
					callback(err || closeErr);
					return;
				}
				callback('', { rowList: result.records.map((oneRecord) => oneRecord.toObject()) });
			});
		});
	};

	const close = (callback) => {
		promiseToCallback(driver.close(), callback);
	};

	return { runQuery, close };
};

module.exports = { connect };
