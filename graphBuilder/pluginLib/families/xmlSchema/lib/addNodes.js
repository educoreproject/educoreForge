'use strict';

// Makes the node of every record, with the edge from its parent.

const { attributeOf } = require('./readNames');
const { constructByName } = require('./schemaConstructs.json');

// The texts of its own annotations. Nothing is taken from a type or a reference.
const findDescription = ({ node }) => {
	const textList = node.children
		.filter(({ construct }) => construct === 'annotation')
		.flatMap(({ children }) => children)
		.filter(({ construct }) => construct === 'documentation')
		.map(({ documentationText }) => documentationText)
		.filter((text) => text.trim() !== '');
	return textList.length > 0 ? textList.join('\n') : undefined;
};

const describeFile = ({ schemaFile }) => ({
	targetNamespace: schemaFile.targetNamespace,
	schemaAttributeList: JSON.stringify(schemaFile.schemaAttributeList),
	schemaSetNameList: JSON.stringify(schemaFile.schemaSetNameList),
});

// The attributes that have a property of their own.
const describeAttributes = ({ node }) =>
	Object.fromEntries(
		Object.entries(constructByName[node.construct].propertyByAttribute)
			.filter(([attributeName, propertyName]) => propertyName && attributeOf(node, attributeName) !== undefined)
			.map(([attributeName, propertyName]) => [propertyName, attributeOf(node, attributeName)]),
	);

const addNodes = ({ recordList, resolveName, labelByNodeKind, graphKit }) => {
	const codeRecordsBySet = Map.groupBy(
		recordList.filter(({ nodeKind }) => nodeKind === 'optionValue'),
		({ parentRecord }) => parentRecord,
	);
	const inlineSetByDeclaration = new Map(
		recordList.filter(({ parentEdgeType }) => parentEdgeType === 'HAS_OPTION_SET').map((record) => [record.parentRecord, record]),
	);

	const listCodesOf = (record) => {
		const writtenName = attributeOf(record.node, 'type');
		const namedType = writtenName && resolveName({ schemaFile: record.schemaFile, writtenName, symbolSpace: 'type' }).target;
		const codeRecordList = codeRecordsBySet.get(inlineSetByDeclaration.get(record) || namedType);
		return codeRecordList && JSON.stringify(codeRecordList.map(({ name }) => name));
	};

	// A field is judged alone, so it carries its codes and what its type's owner says of itself.
	const describeField = (record) => ({
		contextText: record.path,
		optionValueNameList: listCodesOf(record),
		owningTypeDescription: record.parentRecord.role === 'DmeClass' ? findDescription(record.parentRecord) : undefined,
	});

	recordList.forEach((record) => {
		const { node, schemaFile, nodeKind, role, stableId, name, path, owningName, structureList } = record;
		const { parentStableId, parentEdgeType } = record;
		const isFile = nodeKind === 'schemaFile';
		const request = {
			perStandardLabel: labelByNodeKind[nodeKind],
			name,
			description: isFile ? undefined : findDescription(record),
			carriedProperties: {
				xsdConstruct: node.construct,
				xsdLocator: node.locator,
				schemaFile: schemaFile.filePath,
				...(isFile ? describeFile(record) : describeAttributes(record)),
				...(nodeKind === 'property' && describeField(record)),
				// text and not a list, because a list of one comes back from a graph as its one value
				xsdStructureList: structureList.length > 0 ? JSON.stringify(structureList) : undefined,
			},
			origin: `${schemaFile.filePath} ${node.locator}`,
		};
		if (nodeKind === 'optionValue') {
			graphKit.addOptionValue({ ...request, optionSetStableId: parentStableId, optionValueStableId: stableId, path, owningName });
			return;
		}
		graphKit.makeNode({ ...request, role, stableId, structural: { parentId: parentStableId, path, owningName } });
		graphKit.addEdge({
			edgeType: parentEdgeType,
			fromStableId: parentStableId,
			toStableId: stableId,
			origin: request.origin,
		});
	});
};

module.exports = { addNodes };
