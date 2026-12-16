'use strict';

// The explorer reads a node's text from one property only. A standard that keeps its texts elsewhere
// looks to its readers as if it had none.

const rule = ({ settings, report }) => {
	const { textPropertyName, declarationRoleList, sourceTextPropertyNameList } = settings;
	let declarationCount = 0;
	let describedCount = 0;

	const checkLine = ({ line, where }) => {
		if (line.kind !== 'node') {
			return;
		}
		const { labels, properties } = line;
		const isDescribed = Boolean(properties[textPropertyName]?.some((text) => text !== ''));
		if (labels.some((label) => declarationRoleList.includes(label))) {
			declarationCount += 1;
			describedCount += isDescribed ? 1 : 0;
		}
		const sourceName = sourceTextPropertyNameList.find((propertyName) => properties[propertyName]?.length);
		if (sourceName && !isDescribed) {
			report({ detail: `It has ${sourceName} and no ${textPropertyName}.`, where });
		}
	};

	const finishBlock = () => {
		if (declarationCount > 0 && describedCount === 0) {
			report({ detail: `None of the ${declarationCount} classes and properties has a ${textPropertyName}.` });
		}
	};

	return { checkLine, finishBlock };
};

module.exports = rule;
