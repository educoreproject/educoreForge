'use strict';

// What each producer of links may write is in producerRuleTable.

const rule = ({ specification, header, report }) => {
	const producerRules = specification.producerRuleTable[header.producer];
	const { allowedEdgeTypeList, requiredEdgePropertyNameList, optionalEdgePropertyNameList } = producerRules;
	const { fixedEdgePropertyValueTable, nodeCopiesAreRequired, pairLabelPrefix } = producerRules;

	const knownPropertyNames = new Set([...requiredEdgePropertyNameList, ...optionalEdgePropertyNameList]);
	const pairLabel = pairLabelPrefix && `${pairLabelPrefix}${`${header.pairB}_${header.pairA}`.toUpperCase()}`;
	const copiedStableIds = new Set();
	const touchedStableIds = new Set();

	const checkNode = ({ line, where }) => {
		copiedStableIds.add(line.stableId);
		if (!nodeCopiesAreRequired) {
			report({ detail: `A block of producer ${header.producer} has no nodes.`, where });
			return;
		}
		if (!line.labels.includes(pairLabel)) {
			report({ detail: `The node lacks the label ${pairLabel}.`, where });
		}
	};

	const checkEdge = ({ line, where }) => {
		const { type, properties, fromRef, toRef } = line;
		touchedStableIds.add(fromRef.id).add(toRef.id);
		if (!allowedEdgeTypeList.includes(type)) {
			report({ detail: `An edge of type ${type} is not for producer ${header.producer}.`, where });
		}
		requiredEdgePropertyNameList
			.filter((propertyName) => !properties[propertyName]?.length)
			.forEach((propertyName) => report({ detail: `The edge has no value for ${propertyName}.`, where }));
		Object.keys(properties)
			.filter((propertyName) => !knownPropertyNames.has(propertyName))
			.forEach((propertyName) => report({ detail: `The edge has ${propertyName}, which is not known.`, where }));
		Object.entries(fixedEdgePropertyValueTable)
			.filter(([propertyName]) => properties[propertyName] !== undefined)
			.filter(([propertyName, valueList]) => JSON.stringify(properties[propertyName]) !== JSON.stringify(valueList))
			.forEach(([propertyName, valueList]) =>
				report({ detail: `${propertyName} must be ${JSON.stringify(valueList)}.`, where }),
			);
	};

	const checkByKind = { node: checkNode, edge: checkEdge };
	const checkLine = ({ line, where }) => checkByKind[line.kind]?.({ line, where });

	const finishBlock = () => {
		if (!nodeCopiesAreRequired) {
			return;
		}
		[...touchedStableIds]
			.filter((stableId) => !copiedStableIds.has(stableId))
			.forEach((stableId) => report({ detail: 'An edge touches a node that has no copy here.', where: stableId }));
		[...copiedStableIds]
			.filter((stableId) => !touchedStableIds.has(stableId))
			.forEach((stableId) => report({ detail: 'No edge touches this copy.', where: stableId }));
	};

	return { checkLine, finishBlock };
};

module.exports = rule;
