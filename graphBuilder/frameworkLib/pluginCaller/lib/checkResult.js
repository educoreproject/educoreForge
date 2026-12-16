'use strict';

// Checks what a plugin gave back: its fields, against the method's specification; then what only
// that method promises, in resultChecks/<pluginKind>.js.

const { checkFields } = require('../../validators/lib/checkFields');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

//START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ vocabulary }) => {
		const mostShown = 10;

		const listFieldProblems = ({ fieldList, result }) =>
			checkFields({ fieldList, value: result }).map(({ message, where }) => (where ? `${message} (at ${where})` : message));

		// A check gives a list of sentences, empty when all is well.
		const listMethodProblems = ({ pluginKind, pluginName, methodSpecification, request, result, reference }) => {
			const resultCheck = require(`./resultChecks/${pluginKind}`)[methodSpecification.methodName];
			return resultCheck
				? resultCheck({ pluginName, request, result, reference, vocabulary, methodSpecification })
				: [];
		};

		// checkResult({ pluginKind, pluginName, methodSpecification, request, result, reference }) -> text, or ''
		const checkResult = (context) => {
			const { methodSpecification, result } = context;
			const fieldProblemList = listFieldProblems({ fieldList: methodSpecification.resultFieldList, result });
			const problemList = fieldProblemList.length > 0 ? fieldProblemList : listMethodProblems(context);
			return describeProblems(problemList);
		};

		// After an error only some methods still owe a result, such as what was paid before it failed.
		const checkErrorResult = ({ methodSpecification: { errorResultFieldList }, result }) =>
			errorResultFieldList
				? describeProblems(listFieldProblems({ fieldList: errorResultFieldList, result }))
				: '';

		const describeProblems = (problemList) => {
			const leftOverCount = problemList.length - mostShown;
			const shownText = problemList.slice(0, mostShown).join('; ');
			return leftOverCount > 0 ? `${shownText}; and ${leftOverCount} more` : shownText;
		};

		return { checkResult, checkErrorResult };
	};

//END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
