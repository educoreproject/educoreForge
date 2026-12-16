'use strict';

// What the graph says of the Ed-Fi model, as a list of { statementKey, statement }.
//
// What nothing here reads is a statement too. The source says no such thing, so it counts as
// invented. That is also how a value of another standard would show, on a node of this one.

const { derivedPropertyNameList } = require('./graphProperties.json');
const { listEdgeStatements } = require('./listEdgeStatements');
const { openNode } = require('./openNode');
const { sayOne, sayUnread } = require('./statementForms');

const ownRoleList = ['DmeStandardRoot', 'DmeEmbedText'];
const embedEdgeType = 'EMBEDS_TEXT_OF';

// Where a node names things of other standards. Ed-Fi's files name none.
const namesNoOther = ([propertyName, found]) => propertyName === 'crossRefs' && found === '[]';

const listGraphStatements = ({ nodeList, edgeList, stableUriPropertyName }) => {
	const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));
	const openedList = nodeList
		.filter(({ role }) => !ownRoleList.includes(role))
		.map((node) => ({ node, ...openNode({ node, nodeByStableId }) }));
	const placeByStableId = new Map(openedList.map(({ node, place }) => [node.stableId, place]));

	const sayNode = ({ node, place, predicateByName, readNameList, statementList }) => {
		const knownNames = new Set([...derivedPropertyNameList, ...readNameList, stableUriPropertyName]);
		const entryList = Object.entries(node.propertyByName).filter((entry) => !namesNoOther(entry));

		const sayProperty = ([propertyName, found]) => {
			if (predicateByName[propertyName]) {
				return [sayOne({ place, predicate: predicateByName[propertyName], object: found })];
			}
			return knownNames.has(propertyName) ? [] : [sayUnread(node.stableId, propertyName, JSON.stringify(found))];
		};
		return [...statementList, ...entryList.flatMap(sayProperty)];
	};

	return [
		...openedList.flatMap(sayNode),
		...listEdgeStatements({
			edgeList: edgeList.filter(({ edgeType }) => edgeType !== embedEdgeType),
			...{ nodeByStableId, placeByStableId },
		}),
	];
};

module.exports = { listGraphStatements };
