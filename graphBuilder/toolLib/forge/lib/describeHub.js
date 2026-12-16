'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin }) =>
	({ standardKey }, callback) => {
		callPlugin({ pluginKind: 'forge', pluginName: standardKey, methodName: 'describeHub', request: {} }, (err, described) => {
			callback(err && `${moduleName}: ${err}`, described);
		});
	};

module.exports = moduleFunction({ moduleName });
