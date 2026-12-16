'use strict';

// The version that the core model states of itself, in its package.json:
// readProjectVersion({ sourcePath }, callback) gives { projectVersion }. The file has a "version" too:
// that is the package's, not the standard's.

const path = require('path');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ readText }) => {
		const parseJson = (text) => {
			try {
				return { fault: '', parsedJson: JSON.parse(text) };
			} catch (syntaxError) {
				return { fault: syntaxError.message };
			}
		};

		const readProjectVersion = ({ sourcePath }, callback) => {
			const filePath = path.join(sourcePath, 'metaEdModel', 'package.json');
			readText({ filePath }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { fault, parsedJson } = parseJson(result.text);
				const projectVersion = parsedJson?.metaEdProject?.projectVersion;
				if (!projectVersion) {
					callback(`${moduleName}: ${filePath}: ${fault || 'no metaEdProject.projectVersion'}`);
					return;
				}
				callback('', { projectVersion });
			});
		};

		return { readProjectVersion };
	};

module.exports = moduleFunction({ moduleName });
