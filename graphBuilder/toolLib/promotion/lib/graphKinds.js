'use strict';

const { kindList } = require('./graphKindRules.json');

// The name becomes a container's, an index's and a folder's.
const graphNamePattern = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const findKind = ({ graphName }) => kindList.find(({ namePrefix }) => graphName.startsWith(namePrefix));

const describePrefixes = () => kindList.map(({ namePrefix }) => namePrefix).join(', ');

// What is wrong with the request, or ''. Whether the new name is free is asked elsewhere.
const findRequestFault = ({ graphName, newGraphName, replacesGraphName, leftOutList = [] }) => {
	const oldKind = findKind({ graphName });
	const newKind = findKind({ graphName: newGraphName });

	const wrongName = [newGraphName, replacesGraphName].find((name) => name && !graphNamePattern.test(name));
	if (wrongName) {
		return `${wrongName} is no name for a graph: letters, digits, _ . and - only`;
	}
	if (!oldKind || !newKind) {
		return `${oldKind ? newGraphName : graphName} is of no known kind. A graph's name starts with ${describePrefixes()}`;
	}
	if (!newKind.madeFromKindList.includes(oldKind.kindName)) {
		const allowedText = newKind.madeFromKindList.join(', ') || 'nothing but a replay';
		return `${newGraphName} can't be made from ${graphName}: ${newKind.kindName} is made from ${allowedText}`;
	}
	if (newKind.checkNameList.includes('nothingMissing') && !replacesGraphName) {
		return `replacesGraphName is missing: the gold that ${newGraphName} follows, or none`;
	}
	if (replacesGraphName === 'none' && leftOutList.length > 0) {
		return 'leftOutList says what the old gold had and the new one lacks, so it needs an old gold and not none';
	}
	return '';
};

const mayTearDown = ({ graphName }, callback) => {
	const kind = findKind({ graphName });
	if (!kind) {
		callback('', { allowed: false, reason: `its name starts with none of ${describePrefixes()}` });
		return;
	}
	callback('', {
		allowed: kind.mayBeTornDown,
		reason: kind.mayBeTornDown ? '' : `a graph whose name starts with ${kind.namePrefix} is never torn down`,
	});
};

module.exports = { findKind, findRequestFault, mayTearDown };
