'use strict';

// Keeps one run within its spend limit. Whoever is about to pay reserves the most it can cost, and
// afterwards settles what it did cost.

const makeSpendGuard = ({ spendLimit }) => {
	let spentDollars = 0;
	let heldDollars = 0;

	const reserve = ({ mostDollars }) => {
		const isWithinLimit = spentDollars + heldDollars + mostDollars <= spendLimit;
		heldDollars += isWithinLimit ? mostDollars : 0;
		return isWithinLimit;
	};

	const settle = ({ mostDollars, dollars }) => {
		heldDollars -= mostDollars;
		spentDollars += dollars;
	};

	const getTotals = () => ({ spendLimit, spentDollars, heldDollars });

	return { reserve, settle, getTotals };
};

module.exports = makeSpendGuard;
