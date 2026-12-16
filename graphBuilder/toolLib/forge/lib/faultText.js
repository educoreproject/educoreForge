'use strict';

// Many faults as one error. A run shows up to ten, so that they can be mended together.

const shownFaultCount = 10;

const faultText = ({ faultList }) =>
	faultList.length === 0
		? ''
		: [`${faultList.length} ${faultList.length === 1 ? 'fault' : 'faults'}:`, ...faultList.slice(0, shownFaultCount)].join('\n  ');

module.exports = { faultText };
