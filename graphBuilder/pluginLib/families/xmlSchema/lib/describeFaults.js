'use strict';

const shownFaultCount = 10;

// The text of an error for a list of faults. Empty when there are none.
const describeFaults = ({ faultList }) =>
	faultList.length > 0 ? `${faultList.length} faults\n${faultList.slice(0, shownFaultCount).join('\n')}` : '';

module.exports = { describeFaults };
