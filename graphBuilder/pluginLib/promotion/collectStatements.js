'use strict';

const addStatement = require('./addStatement');

const shownFaultCount = 10;

// made by the program, from what the statements already say
const derivedNameList = ['depth', 'searchText'];

// The statements of one side, and the faults of making them. A key is its parts joined with |, and most statements are only
// their key. What the graph has and no rule reads is added as unread: the source has none like it, so it counts as invented.
//
//     const { statementByKey, faultList, addKey, addUnread, … } = collectStatements();
//     addKey(['triple', 'a b c']);        addKey(['caption', 5, 'Colours'], { omittedKind: 'tableCaption' });
//     callback(describeFaults({ where: 'the source' }), { statementByKey });
const collectStatements = () => {
	const statementByKey = new Map();
	const faultList = [];

	const addKey = (partList, statement = {}) => {
		const fault = addStatement({ statementByKey, statementKey: partList.join('|'), statement });
		if (fault) {
			faultList.push(fault);
		}
	};

	// for a fact that the source may say more than once
	const addOnce = (partList, statement) => {
		if (!statementByKey.has(partList.join('|'))) {
			addKey(partList, statement);
		}
	};

	const addUnread = (...partList) => addKey(['unread', ...partList]);

	const addUnreadProperties = ({ place, propertyByName, readNameList }) =>
		Object.keys(propertyByName)
			.filter((propertyName) => !readNameList.includes(propertyName))
			.forEach((propertyName) => addUnread(place, propertyName, JSON.stringify(propertyByName[propertyName])));

	// the property that repeats the stableId is worth a statement only where it says something else
	const addUnreadOfNode = ({ node: { stableId, propertyByName }, stableUriPropertyName, readNameList }) => {
		const isRepeated = propertyByName[stableUriPropertyName] === stableId;
		addUnreadProperties({
			place: stableId,
			propertyByName,
			readNameList: [...derivedNameList, ...readNameList, ...(isRepeated ? [stableUriPropertyName] : [])],
		});
	};

	// the tier is worth a statement only where it isn't the one that such an edge always has
	const addUnreadOfEdge = ({ edge, readNameList = [], provenanceTier = 'structural' }) => {
		const { edgeType, fromStableId, toStableId, propertyByName } = edge;
		const hasUsualTier = propertyByName.provenanceTier === provenanceTier;
		addUnreadProperties({
			place: `${edgeType} ${fromStableId} ${toStableId}`,
			propertyByName,
			readNameList: [...readNameList, ...(hasUsualTier ? ['provenanceTier'] : [])],
		});
	};

	const describeFaults = ({ where }) =>
		faultList.length > 0
			? `${faultList.length} faults in ${where}:\n${faultList.slice(0, shownFaultCount).join('\n')}`
			: '';

	return { statementByKey, faultList, addKey, addOnce, addUnread, addUnreadOfNode, addUnreadOfEdge, describeFaults };
};

module.exports = collectStatements;
