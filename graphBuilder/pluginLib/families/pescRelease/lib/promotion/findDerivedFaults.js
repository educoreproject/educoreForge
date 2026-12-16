'use strict';

// Some properties repeat what the graph says elsewhere. Each must still say the same.

const unlessBlank = (text = '') => (text.trim() === '' ? undefined : text);

const expectedPropertiesByNodeKind = {
	file: ({ fileAnnotationList, schemaAttributeList }) => ({
		description: undefined,
		fileDocumentation: unlessBlank(
			JSON.parse(fileAnnotationList || '[]').flatMap(({ documentationValueList }) => documentationValueList)[0],
		),
		targetNamespace: JSON.parse(schemaAttributeList || '{}').targetNamespace,
	}),
	code: ({ value }) => ({ name: value }),
};

const listDescriptions = ({ documentationValueList = [] }) => {
	const documentation = unlessBlank(documentationValueList[0]);
	return { documentation, description: documentation };
};

const findDerivedFaults = ({ knownNodeList, listChildren }) => {
	const namespaceByFileName = new Map(
		knownNodeList
			.filter(({ nodeKind }) => nodeKind === 'file')
			.map(({ propertyByName }) => [propertyByName.sourceFileName, propertyByName.targetNamespace]),
	);
	return knownNodeList.flatMap((node) => {
		const { stableId, nodeKind, propertyByName } = node;
		const { targetNamespace, sourceFileName } = propertyByName;
		const expected = {
			...listDescriptions(propertyByName),
			...(targetNamespace && { targetNamespace: namespaceByFileName.get(sourceFileName) }),
			...(nodeKind === 'codeList' && { codeCount: listChildren({ stableId, nodeKind: 'code' }).length }),
			...expectedPropertiesByNodeKind[nodeKind]?.(propertyByName),
		};
		return Object.keys(expected)
			.filter((propertyName) => propertyByName[propertyName] !== expected[propertyName])
			.map(
				(propertyName) =>
					`${stableId}: its ${propertyName} is ${JSON.stringify(propertyByName[propertyName])} and not ${JSON.stringify(expected[propertyName])}`,
			);
	});
};

module.exports = { findDerivedFaults };
