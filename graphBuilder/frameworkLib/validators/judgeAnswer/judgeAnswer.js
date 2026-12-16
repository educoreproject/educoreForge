'use strict';

// The address is always the same. What an answer holds is said by the form that the caller hands in.

const { checkFields } = require('../lib/checkFields');
const { makeStructureValidator } = require('../lib/makeStructureValidator');
const { addressFieldList } = require('./judgeAnswer.specification.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const checkerByForm = new WeakMap();

const getChecker = ({ answerForm }) => {
	if (!checkerByForm.has(answerForm)) {
		checkerByForm.set(
			answerForm,
			makeStructureValidator({
				specification: answerForm,
				fieldList: answerForm.fieldList,
				structureFolder: __dirname,
			}),
		);
	}
	return checkerByForm.get(answerForm);
};

// For a caller without the form, such as the store.
// validateAddress({ address }, callback) -> { problemList }
const validateAddress = ({ address }, callback) =>
	callback('', { problemList: checkFields({ fieldList: addressFieldList, value: address }) });

// validate({ address, judgeAnswer, answerForm }, callback) -> { problemList }
// The address is { promptHash, model, rendererVersion }.
const validate = ({ address, judgeAnswer, answerForm }, callback) => {
	let checker;
	let fault = '';
	try {
		checker = getChecker({ answerForm });
	} catch (err) {
		fault = `${moduleName}: ${err.message}`;
	}
	if (fault) {
		callback(fault);
		return;
	}
	callback('', {
		problemList: [
			...checkFields({ fieldList: addressFieldList, value: address }),
			...checker.findProblems(judgeAnswer),
		],
	});
};

module.exports = { validate, validateAddress };
