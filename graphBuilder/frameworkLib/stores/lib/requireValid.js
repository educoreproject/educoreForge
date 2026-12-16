'use strict';

// Asks the validators about what is to be saved or handed out. They finish before they return, so
// their answer can be read straight after the call.

const { attempt } = require('./attempt');
const { describeProblems } = require('../../validators/lib/problemList');

// What one validator finds wrong, in words, or an empty text.
const findFault = ({ what, validate, request }) => {
	let fault = '';
	validate(request, (err, { problemList = [] } = {}) => {
		fault = err || describeProblems({ problemList });
	});
	return fault && `${what}: ${fault}`;
};

// Each question gives a fault or an empty text. The first fault ends it.
const requireValid = ({ doing, questionList }, callback) => {
	const findFirstFault = () => {
		let fault = '';
		questionList.some((question) => {
			fault = question();
			return fault;
		});
		return fault;
	};
	attempt({ doing, work: findFirstFault }, (err, fault) => callback(err || (fault ? `${doing}: ${fault}` : '')));
};

module.exports = { findFault, requireValid };
