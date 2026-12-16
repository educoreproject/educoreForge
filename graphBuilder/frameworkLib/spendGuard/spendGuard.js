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

	// For the message of a run that failed. Empty when nothing was paid.
	const describeSpending = () =>
		spentDollars > 0
			? `This run spent $${spentDollars.toFixed(4)} of its $${spendLimit}. Every good answer it paid for is saved`
			: '';

	return { reserve, settle, getTotals, describeSpending };
};

module.exports = makeSpendGuard;
