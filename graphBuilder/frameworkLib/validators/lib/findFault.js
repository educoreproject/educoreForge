'use strict';

const { describeProblems } = require('./problemList');

// What one validator finds wrong, in words, or an empty text. Validators finish before they return, so their answer can be
// read straight after the call.
const findFault = ({ what, validate, request }) => {
	let fault = '';
	validate(request, (err, { problemList = [] } = {}) => {
		fault = err || describeProblems({ problemList });
	});
	return fault && `${what}: ${fault}`;
};

module.exports = { findFault };
