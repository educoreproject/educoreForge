'use strict';

// Makes the nodes of the sheet: an entity, its elements, and the options of each. An element also
// leads to every ETL template that uses it.

const stableIds = require('./stableIds');

const makeElementNodes = ({ elementList, graphKit, vocabulary }) => {
	const { rootStableId } = graphKit;

	const makeEntityNode = ({ entityName, origin }) => {
		const stableId = stableIds.forEntity({ entityName });
		graphKit.makeNode({
			role: 'DmeClass',
			perStandardLabel: 'SedmEntity',
			stableId,
			name: entityName,
			structural: { parentId: rootStableId, path: entityName },
			origin,
		});
		const edgeType = vocabulary.rootEdgeTypeFor({ role: 'DmeClass' });
		graphKit.addEdge({ edgeType, fromStableId: rootStableId, toStableId: stableId, origin });
	};

	const makeElementNode = (element) => {
		const { stableId, origin, entityName, elementName, path, description, carriedProperties, templateNameList } = element;
		const entityStableId = stableIds.forEntity({ entityName });
		graphKit.makeNode({
			role: 'DmeProperty',
			perStandardLabel: 'SedmElement',
			stableId,
			name: elementName,
			description,
			structural: { parentId: entityStableId, path, owningName: entityName },
			carriedProperties,
			origin,
		});
		graphKit.addEdge({ edgeType: 'HAS_PROPERTY', fromStableId: entityStableId, toStableId: stableId, origin });

		templateNameList.forEach((templateName) =>
			graphKit.addEdge({
				edgeType: 'REFERENCES',
				fromStableId: stableId,
				toStableId: stableIds.forSupport({ supportKind: 'etlTemplate', identityList: [templateName] }),
				edgeProperties: { locator: 'etlTemplate' },
				origin,
			}),
		);
	};

	// The sheet gives an option set no name, so it has its element's.
	const makeOptionSet = ({ stableId, origin, entityName, elementName, path, optionList }) => {
		const optionSetStableId = stableIds.forOptionSetOfElement({ elementStableId: stableId });
		graphKit.makeNode({
			role: 'DmeOptionSet',
			perStandardLabel: 'SedmOptionSet',
			stableId: optionSetStableId,
			name: elementName,
			structural: { parentId: stableId, path: `${path} / optionSet`, owningName: entityName },
			origin,
		});
		graphKit.addEdge({ edgeType: 'HAS_OPTION_SET', fromStableId: stableId, toStableId: optionSetStableId, origin });

		optionList.forEach(({ code, name }) =>
			graphKit.addOptionValue({
				optionSetStableId,
				optionValueStableId: stableIds.forOption({ optionSetStableId, optionName: code }),
				perStandardLabel: 'SedmOptionValue',
				name,
				path: `${elementName} / ${code}`,
				owningName: elementName,
				carriedProperties: { code },
				origin,
			}),
		);
	};

	Map.groupBy(elementList, ({ entityName }) => entityName).forEach(([firstElement]) => makeEntityNode(firstElement));
	elementList.forEach(makeElementNode);
	elementList.filter(({ optionList }) => optionList.length > 0).forEach(makeOptionSet);
};

module.exports = { makeElementNodes };
