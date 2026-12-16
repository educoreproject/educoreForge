'use strict';

// Many faults as one text, or '' if there are none. It shows up to ten, so that they can be mended together.
//
//     3 faults in the source:
//       line 4: …

const shownFaultCount = 10;

const faultText = ({ faultList, where }) => {
	const countText = `${faultList.length} ${faultList.length === 1 ? 'fault' : 'faults'}${where ? ` in ${where}` : ''}:`;
	return faultList.length === 0 ? '' : [countText, ...faultList.slice(0, shownFaultCount)].join('\n  ');
};

module.exports = { faultText };
