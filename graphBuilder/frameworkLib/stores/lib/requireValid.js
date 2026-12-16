'use strict';

// Asks the validators about what is to be saved or handed out.

const { attempt } = require('./attempt');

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

module.exports = { requireValid };
