'use strict';

// The N-Triples file as { statementListBySubjectIri }, subjects and statements in the file's order

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ sourcePath }, callback) => {
		pluginLib.readTurtle({ filePath: sourcePath }, (err, result) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const statementListBySubjectIri = Object.groupBy(result.statementList, ({ subjectTerm }) => subjectTerm.iri);
			callback('', { parsed: { statementListBySubjectIri } });
		});
	};

module.exports = moduleFunction({ moduleName });
